import { openDB, IDBPDatabase } from "idb";

export interface Farmer {
  id: string;
  fullName: string;
  locality: string;
  mainCrops: string;
  farmSizeHa: number;
  surveyStatus: "draft" | "completed";
  updatedAt: string; // ISO timestamp
  isDeleted: boolean;
  synced: boolean;
}

let dbInstance: IDBPDatabase | null = null;

export async function getDB() {
  if (dbInstance) return dbInstance;

  dbInstance = await openDB("farmers-census-db", 1, {
    upgrade(db) {
      const store = db.createObjectStore("farmers", { keyPath: "id" });
      store.createIndex("by-synced", "synced");
    },
  });

  return dbInstance;
}

// Lecture UI : uniquement les fiches non supprimées
export async function getActiveFarmers(): Promise<Farmer[]> {
  const db = await getDB();
  const all: Farmer[] = await db.getAll("farmers");
  return all
    .filter((f) => !f.isDeleted)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// Création locale immédiate (Offline First)
export async function addFarmer(
  data: Omit<Farmer, "id" | "updatedAt" | "isDeleted" | "synced">
): Promise<Farmer> {
  const db = await getDB();
  const farmer: Farmer = {
    ...data,
    id: crypto.randomUUID(),
    updatedAt: new Date().toISOString(),
    isDeleted: false,
    synced: false,
  };
  await db.add("farmers", farmer);
  return farmer;
}

// Modification locale immédiate
export async function updateFarmer(
  id: string,
  updates: Partial<Omit<Farmer, "id" | "updatedAt" | "synced">>
): Promise<Farmer | null> {
  const db = await getDB();
  const existing: Farmer | undefined = await db.get("farmers", id);
  if (!existing) return null;

  const updated: Farmer = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
    synced: false,
  };
  await db.put("farmers", updated);
  return updated;
}

// Suppression logique (soft delete) pour propager la suppression au serveur
export async function deleteFarmer(id: string): Promise<void> {
  await updateFarmer(id, { isDeleted: true });
}

// Éléments en attente de synchronisation
export async function getUnsyncedFarmers(): Promise<Farmer[]> {
  const db = await getDB();
  const all: Farmer[] = await db.getAll("farmers");
  return all.filter((f) => !f.synced);
}

// Fusion des données reçues depuis le serveur (règle Last-Write-Wins)
export async function mergeRemoteFarmers(remoteFarmers: Omit<Farmer, "synced">[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction("farmers", "readwrite");

  for (const remote of remoteFarmers) {
    const local: Farmer | undefined = await tx.store.get(remote.id);

    // Si absent en local, déjà synchronisé, ou version serveur plus récente -> le serveur gagne
    if (!local || local.synced || remote.updatedAt >= local.updatedAt) {
      await tx.store.put({
        ...remote,
        synced: true,
      });
    }
  }

  await tx.done;
}