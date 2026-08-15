import { fetchRecentMarkets, detectCurrentLeague } from "./fetchExchangeData.js";
import { buildNameMap, resolveName } from "./names.js";
import { buildRateEdges } from "./graph.js";
import { findArbitrageCycles } from "./arbitrage.js";

interface Options {
  league?: string;
  hours: number;
  minVolume: number;
  maxCycles: number;
  minCycleLength: number;
  types: string[];
}

const DEFAULT_TYPES = ["Currency", "Fragment"];

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    hours: 6,
    minVolume: 100,
    maxCycles: 12,
    minCycleLength: 3,
    types: DEFAULT_TYPES,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case "--league":
        opts.league = next();
        break;
      case "--hours":
        opts.hours = Number(next());
        break;
      case "--min-volume":
        opts.minVolume = Number(next());
        break;
      case "--max-cycles":
        opts.maxCycles = Number(next());
        break;
      case "--min-cycle-length":
        opts.minCycleLength = Number(next());
        break;
      case "--allow-pair-cycles":
        opts.minCycleLength = 2;
        break;
      case "--types":
        opts.types = next()
          .split(",")
          .map((t) => t.trim());
        break;
      case "--help":
        printHelp();
        process.exit(0);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`poe-currency-market — find inefficient PoE currency-exchange ratios

Usage: npm start -- [options]

Options:
  --league <name>       League to analyze (default: auto-detected current challenge league)
  --hours <n>           How many recent hourly digests to aggregate (default: 6)
  --min-volume <n>      Minimum traded volume per leg for a pair to be considered (default: 100)
  --max-cycles <n>      Max distinct arbitrage loops to search for (default: 12)
  --min-cycle-length <n> Minimum currencies in a loop to report (default: 3).
                         2-currency "loops" just pit a pair's own lowest_ratio
                         sample against its highest_ratio sample, which may not
                         have been simultaneously tradable — the weakest signal
                         this data source can give.
  --allow-pair-cycles   Shorthand for --min-cycle-length 2
  --types <a,b,c>       poe.ninja exchange categories to include, comma-separated
                         (default: Currency,Fragment). Other options include:
                         Essence,Fossil,Resonator,DeliriumOrb,Oil,Scarab,Omen,
                         Artifact,Runegraft,Tattoo,DivinationCard,Astrolabe,
                         AllflameEmber,DjinnCoin,Ducat,EnshroudingCrystal
`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const league = opts.league ?? (await detectCurrentLeague());

  console.log(`League: ${league}`);
  console.log(`Fetching last ${opts.hours}h of currency-exchange history...`);

  const { markets, hoursFetched } = await fetchRecentMarkets(league, opts.hours);
  const nameMap = buildNameMap(opts.types);

  console.log(`Fetched ${hoursFetched}/${opts.hours} hourly digests, ${markets.length} market records.`);

  // Restrict to the requested categories (default: Currency, Fragment) - the raw
  // feed mixes in divination cards, tattoos, omens, heist coins, etc. that
  // aren't "currency" in the sense being asked about here.
  const allowedLeaves = new Set(Object.keys(nameMap));
  const inScope = markets.filter((m) =>
    m.market_pair.every((id) => allowedLeaves.has(id.split("/").pop() ?? id))
  );
  console.log(`${inScope.length} records within selected categories (${opts.types.join(", ")}).`);

  const edges = buildRateEdges(inScope, opts.minVolume);
  console.log(`Built ${edges.length} directed rate edges (min volume ${opts.minVolume} per leg).`);

  if (edges.length === 0) {
    console.log("No liquid pairs found — try lowering --min-volume or increasing --hours.");
    return;
  }

  const cycles = findArbitrageCycles(edges, opts.maxCycles, opts.minCycleLength);

  if (cycles.length === 0) {
    console.log("\nNo profitable swap loops found in this window. The market looks efficient right now.");
    return;
  }

  // A cycle is only as trustworthy as its shakiest leg. Every edge in it was
  // independently pinned to whichever hour was freshest *for that pair*, so a
  // long chain can quietly splice together several different hours' snapshots -
  // treat loops where every leg held up across most of the fetched window as
  // meaningfully more credible than one resting on a single thin hour.
  const confidenceOf = (c: (typeof cycles)[number]) =>
    c.minHoursObserved >= Math.max(2, Math.ceil(hoursFetched / 2)) ? "higher" : "lower";

  const ranked = [...cycles].sort((a, b) => {
    const confA = confidenceOf(a) === "higher" ? 1 : 0;
    const confB = confidenceOf(b) === "higher" ? 1 : 0;
    if (confA !== confB) return confB - confA;
    return b.profitPct - a.profitPct;
  });

  console.log(`\nFound ${cycles.length} potential arbitrage loop(s), ranked by confidence then profit:\n`);

  for (const [i, cycle] of ranked.entries()) {
    const names = cycle.path.map((id) => resolveName(id, nameMap));
    const confidence = confidenceOf(cycle);
    console.log(
      `#${i + 1}  +${cycle.profitPct.toFixed(2)}%  [${confidence} confidence]  ` +
        `(min liquidity: ${cycle.minVolume} traded, weakest leg seen in ${cycle.minHoursObserved}/${hoursFetched}h)`
    );
    console.log(`   ${names.join(" -> ")}`);
    for (const e of cycle.edges) {
      const fromName = resolveName(e.from, nameMap);
      const toName = resolveName(e.to, nameMap);
      console.log(`     1 ${fromName} -> ${e.rate.toFixed(4)} ${toName}  (vol ${e.volume}, ${e.observedInHours}h)`);
    }
    console.log();
  }

  console.log(
    "Note: rates come from GGG's public currency-exchange feed (~5min delayed, hourly digests) -\n" +
      "recent realized trades and standing order stock, not a live order book. Each leg uses the\n" +
      "freshest hour with enough volume, so a multi-hop loop can still splice together snapshots\n" +
      "from slightly different moments; that's what 'confidence' above is flagging. Extremely large\n" +
      "profit% on '1/Nh' liquidity is usually a single outlier trade, not a real standing opportunity.\n" +
      "Always verify the actual listing in-game before swapping."
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
