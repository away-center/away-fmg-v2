"use server";

import { supabase } from "./supabase";
import type { Deal } from "@/types";

export async function loadDealsAsync(): Promise<Deal[]> {
  const { data, error } = await supabase.from("away_fmg_deals").select("data");
  if (error) {
    console.error("Error loading deals:", error);
    return [];
  }
  return data.map((row) => row.data as Deal);
}

export async function saveDealsAsync(deals: Deal[]): Promise<void> {
  const payload = deals.map((d) => ({ id: d.id, data: d }));
  const { error } = await supabase.from("away_fmg_deals").upsert(payload);
  if (error) {
    console.error("Error saving deals:", error);
  }
}

export async function upsertDealAsync(deal: Deal): Promise<Deal[]> {
  const updated = { ...deal, updatedAt: new Date().toISOString() };
  const { error } = await supabase.from("away_fmg_deals").upsert({
    id: updated.id,
    data: updated,
  });
  if (error) {
    console.error("Error upserting deal:", error);
  }
  return loadDealsAsync();
}

export async function deleteDealAsync(id: string): Promise<Deal[]> {
  const { error } = await supabase.from("away_fmg_deals").delete().eq("id", id);
  if (error) {
    console.error("Error deleting deal:", error);
  }
  return loadDealsAsync();
}

export async function getDealAsync(id: string): Promise<Deal | undefined> {
  const { data, error } = await supabase.from("away_fmg_deals").select("data").eq("id", id).maybeSingle();
  if (error || !data) {
    return undefined;
  }
  return data.data as Deal;
}

export async function patchDealAsync(id: string, patch: Partial<Deal>): Promise<Deal | undefined> {
  const deal = await getDealAsync(id);
  if (!deal) return undefined;
  
  const updated = { ...deal, ...patch, updatedAt: new Date().toISOString() };
  const { error } = await supabase.from("away_fmg_deals").update({ data: updated }).eq("id", id);
  
  if (error) {
    console.error("Error patching deal:", error);
    return undefined;
  }
  return updated;
}

export async function duplicateDealAsync(id: string): Promise<Deal | undefined> {
  const original = await getDealAsync(id);
  if (!original) return undefined;
  
  const copy: Deal = {
    ...JSON.parse(JSON.stringify(original)),
    id: crypto.randomUUID(),
    name: `${original.name} (copy)`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  
  await upsertDealAsync(copy);
  return copy;
}
