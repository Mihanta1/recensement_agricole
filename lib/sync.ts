import { getUnsyncedFarmers, getDB, mergeRemoteFarmers } from "./db";


const LAST_SYNC_KEY = "farmers_last_sync_at";

export async function syncFarmers(): Promise<{ pushed: number; pulled: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { pushed: 0, pulled: 0 };
  }

  const unsynced = await getUnsyncedFarmers();
  let pushedCount = 0;

  if (unsynced.length > 0) {
    const pushRes = await fetch("/api/farmers/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes: unsynced }),
    });

    if (!pushRes.ok) {
      throw new Error("Échec de l'envoi vers le serveur");
    }

    const pushData = await pushRes.json();
    const syncedIds = new Set<string>(
      Array.isArray(pushData.syncedIds) ? pushData.syncedIds : unsynced.map((u) => u.id)
    );

    const db = await getDB();
    const tx = db.transaction("farmers", "readwrite");
    for (const item of unsynced) {
      if (!syncedIds.has(item.id)) continue;
      const current = await tx.store.get(item.id);
      if (current && current.updatedAt === item.updatedAt) {
        await tx.store.put({ ...current, synced: true });
        pushedCount += 1;
      }
    }
    await tx.done;
  }

  const since = typeof window !== "undefined" ? localStorage.getItem(LAST_SYNC_KEY) : null;
  const url = since ? `/api/farmers?since=${encodeURIComponent(since)}` : "/api/farmers";

  const pullRes = await fetch(url);
  if (!pullRes.ok) {
    throw new Error("Échec de récupération depuis le serveur");
  }

  const data = await pullRes.json();
  await mergeRemoteFarmers(data.farmers ?? []);

  if (typeof window !== "undefined" && data.serverTime) {
    localStorage.setItem(LAST_SYNC_KEY, data.serverTime);
  }

  return { pushed: pushedCount, pulled: (data.farmers ?? []).length };
}