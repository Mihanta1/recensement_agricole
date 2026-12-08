# Recensement des Agriculteurs — PWA Offline First


## 1. Thème et justification du besoin hors ligne

L'application permet à des enquêteurs de **recenser des agriculteurs sur le terrain** : identité, localité, cultures principales, superficie exploitée et statut de la fiche (brouillon / recensé).

Le besoin hors ligne est réel : les zones rurales visitées (par exemple à Madagascar) ont souvent une couverture réseau faible ou inexistante. Un enquêteur doit pouvoir saisir, consulter, modifier et supprimer des fiches **sans connexion**, sans perdre de données, puis tout envoyer au serveur dès qu'une connexion revient.

## 2. Fonctionnalités

| Exigence du sujet | Réalisation |
|---|---|
| Application installable | Web App Manifest (`app/manifest.ts`), icônes 192×192 et 512×512, `display: standalone`, couleur de thème orange `#f69c3b` |
| Online / offline | Service Worker : mise en cache de l'application et page de secours hors ligne, rechargement possible sans réseau |
| Offline First | L'interface lit et écrit **uniquement dans IndexedDB** ; le réseau ne sert qu'à synchroniser |
| Base locale | IndexedDB **[via Dexie.js / idb / API native — à préciser]** |
| Synchronisation bidirectionnelle | Envoi des modifications locales (push) puis récupération des données serveur (pull) via API REST |
| Framework | Next.js (React) + TypeScript, Tailwind CSS v4 |
| CRUD | Création, consultation, modification, suppression de fiches |
| Indicateur d'état | Badge « En ligne / Hors ligne », compteur « En attente : N », état de synchro par fiche |
| Sécurité de base | Voir section 8 |

**Fonctionnalités supplémentaires :**
- Recherche instantanée par nom, localité ou culture
- Synchronisation automatique au retour du réseau (événement `online`) et au démarrage
- Thème sombre inspiré de Material UI
- Messages d'état explicites (mode hors ligne, serveur inaccessible, résultat de la synchro)

## 3. Technologies et bibliothèques utilisées

**Client**
- [Next.js](https://nextjs.org/) / [React](https://react.dev/) / TypeScript
- [Tailwind CSS v4](https://tailwindcss.com/)
- IndexedDB **[+ Dexie.js / idb]**
- Service Worker **[écrit à la main / Serwist / next-pwa]**

**Serveur**
- **[Routes API Next.js]**
- PostgreSQL **[avec pg / Drizzle]**

## 4. Architecture

```
┌──────────────────────────── Navigateur ────────────────────────────┐
│  Interface React (app/page.tsx)                                    │
│        │  lit / écrit                                              │
│        ▼                                                           │
│  lib/db.ts ──► IndexedDB  (source de vérité côté client)           │
│        │                                                           │
│  lib/sync.ts ── push / pull ──┐          Service Worker            │
└───────────────────────────────┼──────  (cache app + page offline) ─┘
                                │  HTTPS (API REST, JSON)
                                ▼
                  API REST  ──►  PostgreSQL
```

**Structure du dépôt** 
```
db/
  init.sql            Script d'initialisation de la table PostgreSQL
app/
  page.tsx            Interface (formulaire, recherche, liste, indicateurs)
  layout.tsx          Layout global, polices et styles
  globals.css         Configuration Tailwind CSS v4 et variables de thème
  manifest.ts         Web App Manifest
  sw.ts               Service Worker Serwist
  api/
    farmers/
      route.ts        GET /api/farmers (récupération des fiches côté serveur)
      sync/
        route.ts      POST /api/farmers/sync (réception et upsert des fiches)
lib/
  db.ts               Accès IndexedDB (CRUD local, fiches non synchronisées, fusion)
  sync.ts             Logique de synchronisation bidirectionnelle
  pg.ts               Pool de connexion PostgreSQL (`pg`)
public/
  icons/              Icônes 192x192 et 512x512
  sw.js               Service Worker généré par Serwist au build
```

**Modèle de données d'une fiche (`Farmer`)** 

| Champ | Type | Rôle |
|---|---|---|
| `id` | string (UUID) | Identifiant généré **côté client**, donc créable hors ligne sans collision |
| `fullName`, `locality`, `mainCrops` | string | Informations de l'agriculteur |
| `farmSizeHa` | number | Superficie en hectares |
| `surveyStatus` | `"draft"` \| `"completed"` | Brouillon ou recensé |
| `synced` | boolean | `false` tant que la modification n'a pas été envoyée au serveur |
| `deleted` | boolean | Suppression logique (voir section 5) |
| `updatedAt` | timestamp | Date de dernière modification, utilisée pour les conflits |

## 5. Stratégie de synchronisation

### Écritures faites hors ligne
1. Toute création, modification ou suppression est écrite **immédiatement dans IndexedDB** avec `synced = false`. L'interface se met à jour sans attendre le réseau.
2. Le compteur « En attente » reflète le nombre de fiches avec `synced = false`.
3. La **suppression est logique** : la fiche est marquée `deleted` et masquée de l'interface, mais conservée localement jusqu'à ce que le serveur ait confirmé la suppression. Cela évite de perdre l'information « à supprimer » pendant une période hors ligne.

### Déclenchement
La synchronisation se lance : au démarrage, au retour du réseau (événement `online`), après chaque écriture locale si le réseau est disponible, et via le bouton **Synchroniser**. Hors ligne, elle est ignorée sans erreur et les données restent en file d'attente.

### Déroulement d'un cycle
1. **Push** : envoi au serveur de toutes les fiches `synced = false` (créations, modifications, suppressions).
2. **Pull** : récupération des fiches du serveur.
3. **Fusion** dans IndexedDB selon la règle de conflit ci-dessous.
4. Les fiches acceptées par le serveur passent à `synced = true`. Le message affiche le bilan (« N envoyée(s), M reçue(s) »).

En cas d'échec réseau ou serveur, aucune donnée n'est perdue : les fiches restent `synced = false` et seront renvoyées au prochain cycle.

### Gestion des conflits (deux modifications de la même donnée)
Stratégie proposée : **dernière écriture gagnante (last-write-wins)** fondée sur `updatedAt`.
- Si la version du serveur est plus récente que la version locale, elle remplace la version locale.
- Sinon, la version locale est conservée et sera envoyée au serveur.
- Une suppression est traitée comme une modification : la plus récente l'emporte.

*Limite connue :* cette stratégie peut écraser une modification concurrente. Une évolution possible est une fusion champ par champ ou l'affichage d'un écran de résolution manuelle.

## 6. Installation et lancement

### Prérequis
- Node.js 
- Docker et Docker Compose (pour lancer PostgreSQL 16 en local)

### Étapes
```bash
# 1. Récupérer le projet
git clone [https://github.com/Mihanta1/recensement_agricole.git](https://github.com/Mihanta1/recensement_agricole.git)
cd recensement_agricole
# 2. Installer les dépendances
npm install

# 3. Configurer l'environnement
cp .env.example .env
# puis renseigner DATABASE_URL dans .env

# 4. Démarrer la base de données PostgreSQL
docker compose up -d

# 5. Lancer en développement
npm run dev        # http://localhost:3000
```

### Tester la version PWA (installation, Service Worker, offline)
Le Service Worker Serwist étant désactivé en développement, il faut lancer un build de production :
```bash
npm run build --webpack
npm run start
```
Ouvrir `http://localhost:3000` : `localhost` est considéré comme sécurisé, l'installation est donc possible sans HTTPS en local.

### Variables d'environnement

Le fichier `.env` est ignoré par Git (`.gitignore`). Seul `.env.example`, sans valeur secrète, est versionné.

## 7. Scénario de test (celui de la vidéo de démonstration)

1. **Installation** : installer l'application depuis la barre d'adresse 
2. **En ligne** : créer une fiche, constater l'indicateur « En ligne » et « Synchronisé ».
3. **Coupure réseau** : DevTools → Network → *Offline* (ou mode avion). L'indicateur passe à « Hors ligne ».
4. **Hors ligne** : recharger la page (elle s'affiche toujours), créer, modifier et supprimer des fiches. Le compteur « En attente » augmente.
5. **Retour du réseau** : la synchronisation démarre automatiquement.
6. **Preuve côté serveur** : vérifier dans PostgreSQL (`SELECT * FROM farmers;`) que les fiches créées, modifiées ou marquées is_deleted = true sont enregistrées.
7. **Preuve côté client** : ajouter une fiche directement dans la base serveur, resynchroniser, elle apparaît dans l'application (et dans DevTools → Application → IndexedDB).

## 8. Sécurité

- Déploiement local / HTTPS : l'application est exécutée en local sur http://localhost:3000 (contexte sécurisé pour les PWA)
- **Aucun secret dans le dépôt** : identifiants de base de données dans des variables d'environnement, `.env` ignoré par Git.
- **Pas d'injection HTML** : les données saisies sont affichées via React, qui échappe automatiquement le contenu. `dangerouslySetInnerHTML` n'est jamais utilisé.
- Validation des entrées : validation côté formulaire (required, types numériques/statuts) et sécurisation des types/dates côté route API (POST /api/farmers/sync).


## 9. Limites et améliorations possibles

- Résolution de conflits plus fine (fusion par champ, résolution manuelle)
- Authentification des enquêteurs et fiches rattachées à un utilisateur
- Export des données (CSV)
- Notifications (fin de synchronisation)

## 10. Références

Next.js, React, Tailwind CSS, **[Dexie.js / idb]**, **[PostgreSQL + client]**, MDN Web Docs (Service Workers, IndexedDB, Web App Manifest), LogRocket — Next.js 16 PWA Offline Support