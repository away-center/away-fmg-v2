import type { Deal } from "@/types";

const STORAGE_KEY = "away_fmg_deals_v1";

export function loadDeals(): Deal[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as Deal[];
  } catch {
    return [];
  }
}

export function saveDeals(deals: Deal[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(deals));
}

export function upsertDeal(deal: Deal): Deal[] {
  const all = loadDeals();
  const idx = all.findIndex((d) => d.id === deal.id);
  const updated = { ...deal, updatedAt: new Date().toISOString() };
  if (idx >= 0) all[idx] = updated;
  else all.push(updated);
  saveDeals(all);
  return all;
}

export function deleteDeal(id: string): Deal[] {
  const all = loadDeals().filter((d) => d.id !== id);
  saveDeals(all);
  return all;
}

export function getDeal(id: string): Deal | undefined {
  return loadDeals().find((d) => d.id === id);
}

/** Patch a single deal by id. Returns the updated deal. */
export function patchDeal(id: string, patch: Partial<Deal>): Deal | undefined {
  const all = loadDeals();
  const idx = all.findIndex((d) => d.id === id);
  if (idx < 0) return undefined;
  const updated = { ...all[idx], ...patch, updatedAt: new Date().toISOString() };
  all[idx] = updated;
  saveDeals(all);
  return updated;
}

export function duplicateDeal(id: string): Deal | undefined {
  const original = getDeal(id);
  if (!original) return undefined;
  const copy: Deal = {
    ...JSON.parse(JSON.stringify(original)),
    id: crypto.randomUUID(),
    name: `${original.name} (copy)`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  upsertDeal(copy);
  return copy;
}
