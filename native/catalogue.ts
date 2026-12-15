import { files } from "starhermit:engine";
import { storage } from "starhermit:storage";
import { Content, type Entry, type Vehicle } from "./classic.ts";

export type CatalogueMode = "relax" | "lot-challenge";
export const TIER_SIZE = 1800;
export const TIERS = 5;
export const LOT_COUNT = TIER_SIZE * TIERS;
export const LOTS_PER_PAGE = 20;
export const PAGES_PER_TIER = TIER_SIZE / LOTS_PER_PAGE;
export const PAGE_COUNT = LOT_COUNT / LOTS_PER_PAGE;
export const TIERS_BY_MODE = {
  relax: [[2, 3], [4, 5], [6, 7], [8, 9], [10, 13]],
  "lot-challenge": [[3, 5], [6, 8], [9, 11], [12, 14], [15, 24]],
} as const;

export function isCatalogue(mode: string): mode is CatalogueMode { return mode === "relax" || mode === "lot-challenge"; }

const rows = new Map<string, readonly string[]>();
export function catalogueRows(mode: CatalogueMode, tier: number): readonly string[] {
  const key = `${mode}-${tier + 1}`;
  let value = rows.get(key);
  if (!value) {
    value = files.readJson(`assets/catalogues/${key}.json`) as unknown as string[];
    rows.set(key, value);
  }
  return value;
}

function seedFor(mode: CatalogueMode, index: number): number {
  return (mode === "relax" ? 0x504b0000 : 0x504c0000) + index;
}

export function lotKey(mode: CatalogueMode, index: number): string { return `${mode}:${seedFor(mode, index)}`; }

export function catalogueLot(mode: CatalogueMode, index: number): Entry | null {
  if (!Number.isInteger(index) || index < 0 || index >= LOT_COUNT) return null;
  const tier = Math.floor(index / TIER_SIZE);
  const row = catalogueRows(mode, tier)[index % TIER_SIZE]!;
  const [depth, positions] = row.split(":");
  const par = Number(depth);
  const vehicles = positions!.split(" ").map((code, id): Vehicle => ({
    id, x: Number(code[0]), y: Number(code[1]), len: Number(code[2]), ori: code[3] === "h" ? "h" : "v", target: id === 0,
  }));
  return {
    id: `${mode}-${index + 1}`, catalogueIndex: index, version: Content.CONTENT_VERSION,
    seed: seedFor(mode, index), par, level: { vehicles }, mechanics: ["slide"], tutorial: false, mastery: false,
    theme: Content.THEMES[tier]!.id,
    ...(mode === "lot-challenge" ? { challenge: { kind: "move-limit", moveLimit: par + 2, timeLimit: null, noHint: false } } : {}),
  };
}

export function readCataloguePage(mode: CatalogueMode): number {
  try {
    const page = Number(storage.getText(`catalogue.page.${mode}`) ?? "0");
    return Number.isInteger(page) && page >= 0 && page < PAGE_COUNT ? page : 0;
  } catch { return 0; }
}

export function writeCataloguePage(mode: CatalogueMode, page: number): void {
  try { storage.set(`catalogue.page.${mode}`, String(page)); }
  catch (e) { console.warn(`catalogue page: ${String(e)}`); }
}
