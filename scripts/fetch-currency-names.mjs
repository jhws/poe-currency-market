// Regenerates data/currency-names.json - a static, offline snapshot of
// "internal item id" -> "friendly name" mappings, grouped by exchange
// category. This is reference data (chaos-orb-is-called-Chaos-Orb doesn't
// change hour to hour), so the app reads it from disk at runtime instead of
// hitting poe.ninja on every run. Re-run this after a league launch to pick
// up that league's new currency-like items (omens, tattoos, etc).
//
// Usage: node scripts/fetch-currency-names.mjs [league]

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.join(__dirname, "..", "data", "currency-names.json");

const USER_AGENT = "poe-currency-market/0.1 (personal arbitrage-finder tool)";
const NINJA_BASE = "https://poe.ninja/poe1/api/economy";

// All exchange categories poe.ninja tracks for PoE1.
const TYPES = [
  "Currency",
  "Fragment",
  "Runegraft",
  "AllflameEmber",
  "Tattoo",
  "Omen",
  "DjinnCoin",
  "Ducat",
  "EnshroudingCrystal",
  "DivinationCard",
  "Artifact",
  "Oil",
  "DeliriumOrb",
  "Scarab",
  "Astrolabe",
  "Fossil",
  "Resonator",
  "Essence",
];

async function detectLeague() {
  const res = await fetch(`${NINJA_BASE}/leagues`, { headers: { "User-Agent": USER_AGENT } });
  const leagues = await res.json();
  const main = leagues.find((l) => l.id !== "Standard" && !l.id.startsWith("Hardcore"));
  return main?.id ?? leagues[0]?.id ?? "Standard";
}

function basenameFromImage(image) {
  const last = image?.split("/").pop();
  if (!last) return null;
  return last.replace(/\.\w+$/, "");
}

async function fetchTypeNames(league, type) {
  const url = `${NINJA_BASE}/exchange/current/overview?league=${encodeURIComponent(
    league
  )}&type=${encodeURIComponent(type)}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) return {};
  const data = await res.json();
  const names = {};
  for (const item of data.items ?? []) {
    const base = basenameFromImage(item.image);
    if (base) names[base] = item.name;
  }
  return names;
}

async function main() {
  const league = process.argv[2] ?? (await detectLeague());
  console.log(`Fetching currency names for league "${league}"...`);

  const output = {};
  for (const type of TYPES) {
    output[type] = await fetchTypeNames(league, type);
    console.log(`  ${type}: ${Object.keys(output[type]).length} items`);
  }

  writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2) + "\n");
  console.log(`Wrote ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
