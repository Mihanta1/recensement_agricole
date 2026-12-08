"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  Farmer,
  getActiveFarmers,
  addFarmer,
  updateFarmer,
  deleteFarmer,
  getUnsyncedFarmers,
} from "@/lib/db";
import { syncFarmers } from "@/lib/sync";

const labelCls =
  "block text-xs font-semibold uppercase tracking-wider text-muted";
const inputCls =
  "w-full rounded-xl border border-border bg-input px-4 py-2.5 text-sm text-foreground placeholder:text-muted transition hover:border-muted focus:border-muted focus:outline-none";

export default function HomePage() {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [search, setSearch] = useState<string>("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [locality, setLocality] = useState("");
  const [mainCrops, setMainCrops] = useState("");
  const [farmSizeHa, setFarmSizeHa] = useState("1");
  const [surveyStatus, setSurveyStatus] = useState<"draft" | "completed">(
    "draft",
  );

  const refreshLocalState = useCallback(async () => {
    const [active, unsynced] = await Promise.all([
      getActiveFarmers(),
      getUnsyncedFarmers(),
    ]);
    setFarmers(active);
    setPendingCount(unsynced.length);
  }, []);

  const runSync = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setStatusMessage(
        "Mode hors ligne : les modifications sont sauvegardées dans IndexedDB.",
      );
      await refreshLocalState();
      return;
    }
    setSyncing(true);
    try {
      const res = await syncFarmers();
      await refreshLocalState();
      setStatusMessage(
        `Synchronisation terminée (${res.pushed} envoyée(s), ${res.pulled} reçue(s)).`,
      );
    } catch {
      setStatusMessage("Serveur inaccessible : données conservées localement.");
    } finally {
      setSyncing(false);
    }
  }, [refreshLocalState]);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    refreshLocalState();
    runSync();

    const handleOnline = () => {
      setIsOnline(true);
      runSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setStatusMessage(
        "Connexion coupée : l'application continue de fonctionner hors ligne.",
      );
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refreshLocalState, runSync]);

  function resetForm() {
    setEditingId(null);
    setFullName("");
    setLocality("");
    setMainCrops("");
    setFarmSizeHa("1");
    setSurveyStatus("draft");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !locality.trim() || !mainCrops.trim()) return;

    const payload = {
      fullName: fullName.trim(),
      locality: locality.trim(),
      mainCrops: mainCrops.trim(),
      farmSizeHa: Number(farmSizeHa) || 0,
      surveyStatus,
    };

    if (editingId) {
      await updateFarmer(editingId, payload);
      setStatusMessage("Fiche mise à jour localement.");
    } else {
      await addFarmer(payload);
      setStatusMessage("Nouvelle fiche enregistrée localement.");
    }

    resetForm();
    await refreshLocalState();
    if (navigator.onLine) {
      await runSync();
    }
  }

  function handleEdit(farmer: Farmer) {
    setEditingId(farmer.id);
    setFullName(farmer.fullName);
    setLocality(farmer.locality);
    setMainCrops(farmer.mainCrops);
    setFarmSizeHa(String(farmer.farmSizeHa));
    setSurveyStatus(farmer.surveyStatus);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleDelete(id: string) {
    await deleteFarmer(id);
    if (editingId === id) resetForm();
    await refreshLocalState();
    setStatusMessage(
      "Fiche supprimée localement (en attente de synchro serveur).",
    );
    if (navigator.onLine) {
      await runSync();
    }
  }

  const filteredFarmers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return farmers;
    return farmers.filter(
      (f) =>
        f.fullName.toLowerCase().includes(q) ||
        f.locality.toLowerCase().includes(q) ||
        f.mainCrops.toLowerCase().includes(q),
    );
  }, [farmers, search]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {/* En-tête */}
        <header className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center rounded-full  px-3 py-1 text-xs font-semibold text-accent-soft-foreground">
                PWA Offline First • IndexedDB + PostgreSQL
              </span>
              <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                Recensement des Agriculteurs
              </h1>
              <p className="mt-1 max-w-xl text-sm text-muted">
                Saisie terrain instantanée avec ou sans connexion et
                synchronisation bidirectionnelle.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  isOnline
                    ? "bg-success-soft text-success"
                    : "bg-danger-soft text-danger"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isOnline
                      ? "bg-success"
                      : "animate-pulse bg-danger"
                  }`}
                />
                {isOnline ? "En ligne" : "Hors ligne"}
              </span>

              <span className="rounded-full bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-accent-soft-foreground">
                En attente : {pendingCount}
              </span>

              <button
                type="button"
                onClick={runSync}
                disabled={!isOnline || syncing}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {syncing ? "Synchronisation..." : "Synchroniser"}
              </button>
            </div>
          </div>
        </header>

        {/* Notification d'état */}
        {statusMessage && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm shadow-sm"
          >
            {statusMessage}
          </div>
        )}

        {/* Formulaire */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <h2 className="text-base font-semibold">
            {editingId
              ? "Modifier la fiche d'un agriculteur"
              : "Nouvelle fiche de recensement"}
          </h2>

          <form
            onSubmit={handleSubmit}
            className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2"
          >
            <div className="space-y-1.5">
              <label htmlFor="fullName" className={labelCls}>
                Nom et prénom
              </label>
              <input
                id="fullName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex. Rakoto Jean"
                className={inputCls}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="locality" className={labelCls}>
                Localité / Zone
              </label>
              <input
                id="locality"
                type="text"
                required
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="Ex. Zone Nord"
                className={inputCls}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="mainCrops" className={labelCls}>
                Cultures principales
              </label>
              <input
                id="mainCrops"
                type="text"
                required
                value={mainCrops}
                onChange={(e) => setMainCrops(e.target.value)}
                placeholder="Ex. Riz, Manioc"
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="farmSize" className={labelCls}>
                  Superficie (ha)
                </label>
                <input
                  id="farmSize"
                  type="number"
                  step="0.1"
                  min="0"
                  value={farmSizeHa}
                  onChange={(e) => setFarmSizeHa(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="status" className={labelCls}>
                  Statut
                </label>
                <select
                  id="status"
                  value={surveyStatus}
                  onChange={(e) =>
                    setSurveyStatus(
                      e.target.value === "completed" ? "completed" : "draft",
                    )
                  }
                  className={`${inputCls} cursor-pointer`}
                >
                  <option value="draft">Brouillon</option>
                  <option value="completed">Recensé</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4 sm:col-span-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-muted transition hover:bg-input hover:text-foreground active:scale-[0.98]"
                >
                  Annuler
                </button>
              )}
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground shadow-md transition hover:bg-accent-hover active:scale-[0.98]"
              >
                <span>{editingId ? "✓" : "+"}</span>
                <span>
                  {editingId
                    ? "Enregistrer la modification"
                    : "Ajouter l'agriculteur"}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Liste des fiches */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-bold">
              Fiches enregistrées ({filteredFarmers.length})
            </h2>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, localité ou culture..."
              className={`${inputCls} sm:w-80`}
            />
          </div>

          {filteredFarmers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-sm text-muted">
              Aucune fiche correspondante.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredFarmers.map((f) => (
                <article
                  key={f.id}
                  className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-sm transition hover:bg-input"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold">{f.fullName}</h3>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          f.surveyStatus === "completed"
                            ? "bg-success-soft text-success"
                            : "bg-accent-soft text-accent-soft-foreground"
                        }`}
                      >
                        {f.surveyStatus === "completed"
                          ? "Recensé"
                          : "Brouillon"}
                      </span>
                    </div>

                    <dl className="mt-3 space-y-1 text-sm">
                      <div className="flex gap-2">
                        <dt className="text-muted">Localité :</dt>
                        <dd className="font-medium">{f.locality}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="text-muted">Cultures :</dt>
                        <dd className="font-medium">
                          {f.mainCrops} •{" "}
                          <span className="text-accent-soft-foreground">
                            {f.farmSizeHa} ha
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                    <span
                      className={`text-xs font-medium ${
                        f.synced ? "text-success" : "text-accent-soft-foreground"
                      }`}
                    >
                      {f.synced ? "✓ Synchronisé" : " En attente de synchro"}
                    </span>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(f)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium transition hover:bg-input"
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(f.id)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-danger transition hover:bg-danger-soft"
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}