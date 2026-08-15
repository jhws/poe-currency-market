import type { ExchangeMarket, RateEdge } from "./types.js";

/**
 * Converts every observed market pair into up to two directed edges (A->B, B->A),
 * each carrying the rate actually observed for that direction in the freshest
 * hourly digest that has it.
 *
 * `lowest_ratio` and `highest_ratio` are two independently-sampled trade ratios
 * for the pair (not a clean bid/ask split - whichever currency is scarcer gets
 * pinned to 1 on both). Within a single hour we take whichever of the two
 * yields more output per unit input, since that's the best rate a trader could
 * actually have gotten *that hour*. Across hours we deliberately do NOT take a
 * running max: chaining together peak rates from several different, possibly
 * hours-apart moments overstates what's simultaneously available and produces
 * phantom "arbitrage" on pairs that are actually efficient. Instead we prefer
 * the most recent hour a pair clears the volume bar, so the whole graph
 * reflects one coherent snapshot in time; `markets` MUST be ordered most-recent
 * hour first for this to hold (see fetchRecentMarkets).
 */
export function buildRateEdges(markets: ExchangeMarket[], minVolume: number): RateEdge[] {
  // key: "from|to" -> accumulated edge
  const edges = new Map<string, RateEdge>();

  for (const m of markets) {
    const [c0, c1] = m.market_pair;
    // Require real trading activity on *both* legs, not just a combined total -
    // otherwise one side dominates and a single noisy trade on the thin side
    // can produce a wildly inflated rate.
    const minLegVolume = Math.min(m.volume_traded[c0] ?? 0, m.volume_traded[c1] ?? 0);
    if (minLegVolume < minVolume) continue;

    // Collapse lowest_ratio and highest_ratio into a single best rate per
    // direction *for this one market record*, so each hourly digest only ever
    // contributes one sample to observedInHours per direction.
    const sampleRates = [m.lowest_ratio, m.highest_ratio].filter((r) => r[c0] > 0 && r[c1] > 0);
    const bestRate = (from: string, to: string) =>
      sampleRates.length ? Math.max(...sampleRates.map((r) => r[to] / r[from])) : NaN;

    const directions: Array<{ from: string; to: string }> = [
      { from: c0, to: c1 },
      { from: c1, to: c0 },
    ];

    for (const { from, to } of directions) {
      const rate = bestRate(from, to);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      const key = `${from}|${to}`;
      const existing = edges.get(key);
      const volume = m.volume_traded[from] ?? 0;
      if (!existing) {
        // First (freshest) hour to clear the volume bar sets the rate for good.
        edges.set(key, { from, to, rate, volume, observedInHours: 1 });
      } else {
        existing.volume += volume;
        existing.observedInHours += 1;
      }
    }
  }

  return [...edges.values()];
}
