# poe-currency-market

Finds inefficient currency-exchange loops in Path of Exile, swap chains like Divine -> Chaos -> Exalted -> Divine that leave you with more than you started with.

> Not affiliated with or endorsed by Grinding Gear Games in any way. Provided as-is, no warranty. Read the caveats below before acting on anything it reports.

## How it works

It pulls recent hourly digests from GGG's public currency-exchange feed (`web.poecdn.com/api/currency-exchange`), which gives real trade ratios between specific currency pairs rather than a single chaos-equivalent price. Those ratios become a directed graph, where an edge A->B is the best rate seen for turning A into B. Bellman-Ford then hunts for negative cycles in `-log(rate)` space, which is just a fast way of finding loops whose rates multiply out to more than 1.

The current league is auto-detected the same way: whichever non-Standard, non-Hardcore, non-private league shows up most in the freshest hour's data. The app only talks to one external source at runtime, GGG's feed. poe.ninja is only touched by the offline name-refresh script below.

## Usage

```bash
npm start
```

```bash
npm start -- --league Standard --hours 12 --min-volume 200 --types Currency,Fragment,Essence
```

`npm start -- --help` for the full flag list.

## Currency names

`data/currency-names.json` maps GGG's internal item ids (like `CurrencyRerollRare`) to friendly names (`Chaos Orb`), grouped by category. It's a static snapshot rather than something fetched live, since names don't change hour to hour. A new league can add omens, tattoos, or other items the snapshot doesn't know about yet, though. Refresh it with:

```bash
npm run refresh-names
```

Anything unresolved just falls back to its raw internal id until you do.

**How the mapping works:** GGG's feed and poe.ninja don't share a lookup table, so `scripts/fetch-currency-names.mjs` matches them a different way. poe.ninja's item `image` URL happens to end in the same filename as GGG's internal id (both call Chaos Orb `CurrencyRerollRare`), so stripping that URL down to its basename gives a key that lines up across both APIs. Found by comparing raw responses side by side; if poe.ninja ever changes its image URL format, `basenameFromImage()` in that script is the one place to fix.

## Before you trust a result

This is the only public source of real pairwise trade data GGG exposes, and there's no live order-book API. A few things follow from that:

- Everything's at least ~5 minutes stale, since the feed only publishes completed hours.
- The two ratio fields per pair (`lowest_ratio`, `highest_ratio`) aren't a documented bid/ask spread. We treat them as two samples and take whichever gives the better rate in each direction, a reasonable read but not a certain one.
- A multi-hop loop can quietly stitch together different hours across its legs, since each edge picks its own freshest qualifying hour. The CLI only marks a loop "higher confidence" when every leg held up across most of the fetched window.
- Huge profit percentages backed by thin liquidity (like `1/6h`) are almost always a single outlier trade, not something you could actually repeat.

Check the real listing in-game before swapping.

## Wishlist

Right now every run is a one-off snapshot. Nothing gets saved, so there's no way to tell if a loop is a fluke or something that keeps showing up. Ideas for later:

- Persist each run's edges and cycles somewhere durable (SQLite, or just append-only JSON) instead of only printing to stdout.
- Track how long a given opportunity survives across runs: does it get arbitraged away in an hour, or does it linger for days?
- Chart a pair's rate over time (Chaos/Divine, say) instead of just the freshest hour, to tell a real trend apart from noise.
- Compare across leagues or across a league's lifetime: are certain currencies reliably mispriced early in a league and not later?
