import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { NameMap } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Resolves to <project root>/data/currency-names.json from both src/ (tsx dev)
// and dist/ (compiled), since both sit one level below the project root.
const DATA_PATH = path.join(__dirname, "..", "data", "currency-names.json");

interface NameDataFile {
  [type: string]: { [internalLeaf: string]: string };
}

let cache: NameDataFile | null = null;

function loadData(): NameDataFile {
  if (!cache) {
    cache = JSON.parse(readFileSync(DATA_PATH, "utf8")) as NameDataFile;
  }
  return cache;
}

/**
 * Builds a map from internal item path leaf (e.g. "CurrencyRerollRare") to a
 * friendly display name (e.g. "Chaos Orb"), from the local static snapshot in
 * data/currency-names.json (see scripts/fetch-currency-names.mjs to refresh
 * it). This also implicitly defines category membership: only leaves present
 * under the requested `types` end up in the returned map.
 */
export function buildNameMap(types: string[]): NameMap {
  const data = loadData();
  const map: NameMap = {};
  for (const type of types) {
    for (const [leaf, name] of Object.entries(data[type] ?? {})) {
      map[leaf] = name;
    }
  }
  return map;
}

/** Resolves an internal path like "Metadata/Items/Currency/CurrencyRerollRare" to a friendly name. */
export function resolveName(internalId: string, map: NameMap): string {
  const leaf = internalId.split("/").pop() ?? internalId;
  return map[leaf] ?? leaf;
}

/** All exchange categories present in the local data snapshot. */
export function availableTypes(): string[] {
  return Object.keys(loadData());
}
