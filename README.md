# Solana Daily Pulse

**Long Tail Hackathon — Analytics, Data & Media track · December 2026**

A live dashboard + auto-written daily market recap for Solana. One page, no backend,
no build step. Open it and it tells you, in plain English, what moved on Solana today:
which tokens pumped or dumped, which DEX pools are hot, which pools just launched —
and a short note that reads like a morning briefing. Market data comes from the
CoinGecko public API; onchain pool data comes from the GeckoTerminal public API
(CoinGecko's DEX data service).

**Live demo:** https://levi-xu00.github.io/solana-daily-pulse/app/
**Repository:** https://github.com/levi-xu00/solana-daily-pulse

## What it shows

| Panel | Source | What it answers |
|---|---|---|
| Market overview | `/simple/price`, `/global` | SOL / BTC / ETH prices & 24h change, total market cap, BTC dominance |
| Top gainers & losers · Solana · 24h | `/coins/markets` (Solana ecosystem) | Which Solana tokens moved most, up and down (stablecoins excluded) |
| Trending Solana pools | GeckoTerminal `/networks/solana/trending_pools` | Most-traded Solana DEX pools by 24h volume |
| New pools · last 24h | GeckoTerminal `/networks/solana/new_pools` | Pools created on Solana in the last 24h, newest first |
| Today's note | All of the above | Auto-written recap: biggest mover, biggest loser, hottest pool, newest pool — data only, no invented causes, no predictions |

## How to run

No install, no build, no key required.

```bash
# Option A — open the file directly
open app/index.html

# Option B — serve it (recommended, avoids any file:// quirks)
cd app && python3 -m http.server 8000
# then visit http://localhost:8000
```

The page fetches live data from the CoinGecko public API on load, caches it in
`localStorage` for ~5 minutes, and has a **Refresh data** button. If the API is
unreachable or rate-limited, it shows the last cached data with a clear notice
instead of going blank.

## API key (optional)

The app works with **no key** on CoinGecko's free Demo API. If you have an
Analyst key, you can raise the rate limit in your own local copy:

1. Copy `.env.example` to `.env` (for reference only — the static site does not
   read `.env`; see below).
2. In `app/app.js`, set `CONFIG.apiKey` to your key and `CONFIG.tier` to
   `"demo"` (Demo key, sent as `x-cg-demo-api-key`) or `"pro"` (Analyst key,
   sent as `x-cg-pro-api-key` and using `pro-api.coingecko.com`).

**Never commit a real key.** This repository intentionally ships with
`CONFIG.apiKey` empty; it contains only `.env.example` with placeholders.

## How CoinGecko API is used

Market and price data comes from the CoinGecko public API (`api.coingecko.com/api/v3`);
pool data comes from the GeckoTerminal public API (`api.geckoterminal.com/api/v2`).

> **Why two APIs?** CoinGecko's own `/onchain/*` endpoints reject keyless
> *browser* requests with HTTP 401 ("Requests without API key are not allowed
> for this endpoint") — verified live. GeckoTerminal is CoinGecko's DEX data
> service and serves the same Solana pool data (identical JSON:API format)
> publicly, with no key and CORS enabled, so the pools panels use it instead.
> No API key appears anywhere in this repo or in the deployed site.

| Endpoint | Used for |
|---|---|
| `GET /coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=50&price_change_percentage=24h` | Top gainers & losers among Solana-ecosystem tokens |
| `GET /networks/solana/trending_pools` (GeckoTerminal) | Trending Solana DEX pools, ranked by 24h volume |
| `GET /networks/solana/new_pools?page=1` (GeckoTerminal) | Pools created recently; filtered client-side to the last 24h |
| `GET /simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true` | SOL / BTC / ETH prices for the overview strip and the daily note |
| `GET /global` | Total crypto market cap, 24h change, BTC dominance |

Calls are made sequentially with a ~1.2s gap (5 calls per load), responses are
cached for 5 minutes, and a single failed endpoint never kills the page — the
other panels still render and the failed one falls back to cached values.

## How Solana is used

Solana is the subject and the data source of the whole product:

- **Onchain data is Solana data.** The trending-pools and new-pools panels use
  GeckoTerminal with network id `solana` — these are real Solana DEX
  pools, trades and volumes, not generic market data.
- **The token universe is Solana.** The movers panel is the `solana-ecosystem`
  category on CoinGecko, and SOL is the headline asset of the overview and the
  daily note.
- **The story is a Solana story.** Every panel and every sentence of the daily
  note is about what is happening on Solana today.

## Rate limits (free public APIs)

CoinGecko's free Demo API allows roughly **5–15 calls per minute** (and a
monthly call cap); GeckoTerminal's public API allows about **30 calls per
minute per IP**. The app stays inside both budgets by design:

- **5 calls per full load**, one per endpoint — never more.
- **Sequential calls with a 1.2s gap** between them (a tight burst is what
  trips the 429).
- **5-minute `localStorage` cache** — reloads and revisits within 5 minutes
  make zero API calls.
- **No auto-refresh loop.** Data refreshes only when the user presses Refresh
  (or after the cache expires on a new visit).
- **Graceful degradation.** On a 429 the page shows cached data and a notice
  explaining the limit, instead of erroring out.

## Screenshots

<!-- PUBLISH-TIME: capture real screenshots per submission-assets/screenshot-shotlist.md
     (do not fake these), save into screenshots/, then uncomment: -->
<!--
![Dashboard](screenshots/01-dashboard.png)
![Overview and movers](screenshots/02-overview-movers.png)
![DEX pools](screenshots/03-pools.png)
![Today's note](screenshots/04-daily-note.png)
![Mobile](screenshots/05-mobile.png)
-->

## Demo video

<!-- PUBLISH-TIME: record a ≤3 min walkthrough (script: demo-video-script.md),
     upload to YouTube / Loom (unlisted is fine), then replace this line:
**Watch the 3-minute demo:** <link> -->

## Project structure

```
.
├── README.md
├── LICENSE
├── .env.example
├── app/
│   ├── index.html   # page shell + panels
│   ├── style.css    # dark dashboard theme
│   ├── pulse.js     # pure data logic (formatting, ranking, daily note) — unit-testable
│   └── app.js       # fetch, cache, render, error handling (CONFIG.apiKey lives here, empty)
├── screenshots/     # submission screenshots
└── test/
    ├── markets.json / trending_pools.json / new_pools.json
    ├── simple_price.json / global.json   # real API samples used for testing
    └── (test commands: see below)
```

## Tests

```bash
node --check app/pulse.js && node --check app/app.js
# logic test against the saved real API samples:
node -e "const P=require('./app/pulse.js');const fs=require('fs');
const m=JSON.parse(fs.readFileSync('test/markets.json'));
console.log(P.movers(m).gainers.map(c=>c.symbol+': '+P.fmtPct(c.price_change_percentage_24h)).join(', '));"
```

## Attribution

Data provided by [CoinGecko](https://www.coingecko.com/) and
[GeckoTerminal](https://www.geckoterminal.com/). This product uses their APIs
but is not endorsed by or affiliated with CoinGecko.

## License

MIT — see `LICENSE`.
