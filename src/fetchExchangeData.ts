import type { ExchangeMarket, ExchangeSnapshot } from "./types.js";

const USER_AGENT = "poe-currency-market/0.1 (personal arbitrage-finder tool)";

async function fetchHour(unixHourStart: number): Promise<ExchangeSnapshot | null> {
  const url = `https://web.poecdn.com/api/currency-exchange/${unixHourStart}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) return null;
  return (await res.json()) as ExchangeSnapshot;
}

/**
 * Pulls the last `hours` complete hourly digests from GGG's public currency-exchange
 * feed and returns the markets for a single league, most recent hour first.
 *
 * The current (in-progress) hour is never available (~5min publish delay), so the
 * window starts at the last fully-elapsed hour.
 */
export async function fetchRecentMarkets(
  league: string,
  hours: number
): Promise<{ markets: ExchangeMarket[]; hoursFetched: number }> {
  const nowHour = Math.floor(Date.now() / 1000 / 3600) * 3600;
  const allMarkets: ExchangeMarket[] = [];
  let hoursFetched = 0;

  for (let i = 1; i <= hours; i++) {
    const hourStart = nowHour - i * 3600;
    const snapshot = await fetchHour(hourStart);
    if (!snapshot) continue;
    hoursFetched++;
    for (const m of snapshot.markets) {
      if (m.league === league) allMarkets.push(m);
    }
  }

  return { markets: allMarkets, hoursFetched };
}

/**
 * Guesses the current main challenge league by looking at which league has
 * the most market records in the freshest available hour - Standard,
 * Hardcore variants, and private leagues (their names carry a "(PL12345)"
 * suffix) are excluded, so whatever's left with the highest trade count is
 * almost certainly the current softcore challenge league. Falls back to
 * checking a few more hours back if the freshest one is empty, and to
 * "Standard" if nothing usable turns up at all.
 */
export async function detectCurrentLeague(): Promise<string> {
  const nowHour = Math.floor(Date.now() / 1000 / 3600) * 3600;

  for (let i = 1; i <= 6; i++) {
    const snapshot = await fetchHour(nowHour - i * 3600);
    if (!snapshot) continue;

    const counts = new Map<string, number>();
    for (const m of snapshot.markets) {
      if (m.league === "Standard" || m.league.startsWith("Hardcore") || m.league.includes("(")) {
        continue;
      }
      counts.set(m.league, (counts.get(m.league) ?? 0) + 1);
    }

    if (counts.size > 0) {
      return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }
  }

  return "Standard";
}
