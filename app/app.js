/* Solana Daily Pulse — fetch + render.
   Data: CoinGecko public API (Demo tier) for markets/prices, and the
   GeckoTerminal public API (by CoinGecko) for onchain pool data.
   No key needed to run: CoinGecko's /onchain/* endpoints reject keyless
   browser requests with HTTP 401, while GeckoTerminal serves the same
   pool data publicly with CORS enabled.
   To use an Analyst key later for the CoinGecko calls, set CONFIG.apiKey
   and CONFIG.tier = "pro" (or keep "demo" and the key is sent as
   x-cg-demo-api-key). NEVER hard-code a key here. */
(function () {
  "use strict";

  var CONFIG = {
    apiKey: "",            // optional: paste a CoinGecko key here locally only — never commit
    tier: "demo",          // "demo" -> api.coingecko.com | "pro" -> pro-api.coingecko.com
    cacheMinutes: 5,
    marketsPerPage: 50
  };

  var BASE = CONFIG.tier === "pro"
    ? "https://pro-api.coingecko.com/api/v3"
    : "https://api.coingecko.com/api/v3";

  /* GeckoTerminal (CoinGecko's DEX data API) — free public tier, no key,
     CORS-enabled, same JSON:API pool format as CoinGecko's onchain API. */
  var GT_BASE = "https://api.geckoterminal.com/api/v2";

  var ENDPOINTS = {
    markets: BASE + "/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=" +
      CONFIG.marketsPerPage + "&page=1&price_change_percentage=24h",
    trending: GT_BASE + "/networks/solana/trending_pools",
    newPools: GT_BASE + "/networks/solana/new_pools?page=1",
    price: BASE + "/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true",
    global: BASE + "/global"
  };

  var CACHE_KEY = "solana-daily-pulse-v1";
  var RATE_LIMITED = false;

  function headers() {
    var h = { "Accept": "application/json" };
    if (CONFIG.apiKey) {
      h[CONFIG.tier === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = CONFIG.apiKey;
    }
    return h;
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || !c.savedAt || !c.data) return null;
      return c;
    } catch (e) { return null; }
  }

  function writeCache(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: data })); } catch (e) {}
  }

  function cacheFresh(c) {
    return c && (Date.now() - c.savedAt) < CONFIG.cacheMinutes * 60 * 1000;
  }

  function showNotice(msg) {
    var el = document.getElementById("notice");
    el.innerHTML = msg;
    el.classList.add("show");
  }
  function hideNotice() {
    var el = document.getElementById("notice");
    el.classList.remove("show");
    el.innerHTML = "";
  }

  function setUpdated(id, ts) {
    var el = document.getElementById(id);
    if (el) el.textContent = "Updated " + new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + " · Data: CoinGecko / GeckoTerminal";
  }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------------- fetch all five endpoints --------------------------------
     Sequential with a 1.2s gap between calls: the free Demo tier allows
     roughly 5–15 calls/min, and a tight burst is what trips the 429.
     Per-endpoint resilience: one failed call (429/401/transient) must not
     kill the whole dashboard — successful panels render, failed ones fall
     back to cached data or an empty state. Only a total failure throws. */
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function fetchAll() {
    var keys = Object.keys(ENDPOINTS);
    var results = {};
    var failed = [];
    var chain = Promise.resolve();
    keys.forEach(function (k, i) {
      chain = chain.then(function () {
        if (i > 0) return wait(1200);
      }).then(function () {
        return fetch(ENDPOINTS[k], { headers: headers() })
          .then(function (res) {
            if (res.status === 429) { RATE_LIMITED = true; throw new Error("rate-limit"); }
            if (!res.ok) throw new Error("http-" + res.status);
            return res.json();
          })
          .then(function (json) { results[k] = json; })
          .catch(function (err) { failed.push(k + " (" + err.message + ")"); });
      });
    });
    return chain.then(function () {
      if (Object.keys(results).length === 0) {
        throw new Error(RATE_LIMITED ? "rate-limit" : "all-endpoints-failed");
      }
      return { data: results, failed: failed };
    });
  }

  /* ---------------- renderers ---------------------------------------------- */
  function renderOverview(price, globalData) {
    var el = document.getElementById("overview");
    var sol = (price && price.solana) || {};
    var btc = (price && price.bitcoin) || {};
    var eth = (price && price.ethereum) || {};
    var g = (globalData && globalData.data) || {};
    function stat(label, value, sub, cls) {
      return '<div class="stat"><div class="label">' + label + '</div>' +
        '<div class="value">' + value + '</div>' +
        '<div class="sub ' + (cls || "") + '">' + sub + '</div></div>';
    }
    el.innerHTML =
      stat("SOL price", Pulse.fmtPrice(sol.usd), Pulse.fmtPct(sol.usd_24h_change) + " · 24h", Pulse.pctClass(sol.usd_24h_change)) +
      stat("BTC price", Pulse.fmtPrice(btc.usd), Pulse.fmtPct(btc.usd_24h_change) + " · 24h", Pulse.pctClass(btc.usd_24h_change)) +
      stat("ETH price", Pulse.fmtPrice(eth.usd), Pulse.fmtPct(eth.usd_24h_change) + " · 24h", Pulse.pctClass(eth.usd_24h_change)) +
      stat("Total market cap", Pulse.fmtUsd(g.total_market_cap ? g.total_market_cap.usd : null, 0),
        Pulse.fmtPct(g.market_cap_change_percentage_24h_usd) + " · 24h", Pulse.pctClass(g.market_cap_change_percentage_24h_usd)) +
      stat("BTC dominance", (g.market_cap_percentage && typeof g.market_cap_percentage.btc === "number")
        ? g.market_cap_percentage.btc.toFixed(1) + "%" : "—", "of total market cap", "");
  }

  function coinRow(c) {
    return "<tr><td><span class='coin'>" +
      (c.image ? "<img src='" + esc(c.image) + "' alt='' loading='lazy'>" : "") +
      esc(c.name) + " <span class='sym'>" + esc(c.symbol) + "</span></span></td>" +
      "<td class='num'>" + Pulse.fmtPrice(c.current_price) + "</td>" +
      "<td class='num " + Pulse.pctClass(c.price_change_percentage_24h) + "'>" + Pulse.fmtPct(c.price_change_percentage_24h) + "</td>" +
      "<td class='num'>" + Pulse.fmtUsd(c.market_cap, 0) + "</td></tr>";
  }

  function renderMovers(markets) {
    var mv = Pulse.movers(markets);
    var head = "<tr><th>Token</th><th class='num'>Price</th><th class='num'>24h</th><th class='num'>Market cap</th></tr>";
    document.getElementById("gainers-body").innerHTML =
      mv.gainers.length ? head + mv.gainers.map(coinRow).join("") : "<tr><td class='empty' colspan='4'>No gainers in the last 24h.</td></tr>";
    document.getElementById("losers-body").innerHTML =
      mv.losers.length ? head + mv.losers.map(coinRow).join("") : "<tr><td class='empty' colspan='4'>No losers in the last 24h.</td></tr>";
  }

  function renderTrending(data) {
    var pools = Pulse.trendingPools(data);
    var rows = pools.map(function (a) {
      var vol = (a.volume_usd || {}).h24;
      var chg = (a.price_change_percentage || {}).h24;
      var dex = (a.dex_id || "").toUpperCase();
      return "<tr><td><div class='pool-name'>" + esc(a.name) + "</div>" +
        "<div class='pool-sub'>" + esc(dex) + (a.base_token_price_usd ? " · " + Pulse.fmtPrice(Number(a.base_token_price_usd)) : "") + "</div></td>" +
        "<td class='num'>" + Pulse.fmtUsd(vol, 0) + "</td>" +
        "<td class='num " + Pulse.pctClass(chg) + "'>" + Pulse.fmtPct(chg) + "</td></tr>";
    }).join("");
    document.getElementById("trending-body").innerHTML =
      rows || "<tr><td class='empty' colspan='3'>No trending pools right now.</td></tr>";
  }

  function renderNewPools(data) {
    var pools = Pulse.newPools(data, Date.now());
    var rows = pools.map(function (a) {
      return "<tr><td><div class='pool-name'>" + esc(a.name) + "</div>" +
        "<div class='pool-sub'>" + esc((a.dex_id || "").toUpperCase()) + "</div></td>" +
        "<td class='num'>" + esc(Pulse.hoursAgo(a.pool_created_at, Date.now())) + "</td>" +
        "<td class='num'>" + (a.reserve_in_usd ? Pulse.fmtUsd(Number(a.reserve_in_usd), 0) : "—") + "</td></tr>";
    }).join("");
    document.getElementById("newpools-body").innerHTML =
      rows || "<tr><td class='empty' colspan='3'>No new pools in the last 24 hours.</td></tr>";
  }

  function renderNote(data) {
    var note = Pulse.dailyNote({
      markets: data.markets, trending: data.trending,
      newPools: data.newPools, price: data.price, globalData: data.global
    }, Date.now());
    var html = "<p class='headline'>" + esc(note.lines[0] || "") + "</p>";
    if (note.lines[1]) html += "<p>" + esc(note.lines[1]) + "</p>";
    html += "<ul>" + note.bullets.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("") + "</ul>";
    html += "<div class='stamp'>Auto-written from live CoinGecko data for " + esc(note.dateStr) +
      " (UTC). Statements describe the data only — no causes or predictions are added.</div>";
    document.getElementById("daily-note").innerHTML = html;
  }

  function renderAll(data, savedAt) {
    renderOverview(data.price, data.global);
    renderMovers(data.markets);
    renderTrending(data.trending);
    renderNewPools(data.newPools);
    renderNote(data);
    ["overview-updated", "gainers-updated", "losers-updated", "trending-updated", "newpools-updated"].forEach(function (id) {
      setUpdated(id, savedAt);
    });
    document.getElementById("last-updated").innerHTML =
      "Last updated <b>" + new Date(savedAt).toLocaleString() + "</b> · Next refresh in ~5 min or press Refresh";
  }

  /* ---------------- load flow ------------------------------------------------ */
  function load(force) {
    var btn = document.getElementById("refresh-btn");
    btn.disabled = true;
    hideNotice();
    RATE_LIMITED = false;

    var cached = readCache();
    if (!force && cacheFresh(cached)) {
      renderAll(cached.data, cached.savedAt);
      btn.disabled = false;
      return;
    }

    fetchAll()
      .then(function (out) {
        var data = out.data;
        // Merge fresh results over the previous cache so a failed panel
        // keeps its last good values instead of going blank.
        var prev = readCache();
        if (prev && prev.data) {
          Object.keys(prev.data).forEach(function (k) {
            if (!(k in data)) data[k] = prev.data[k];
          });
        }
        writeCache(data);
        renderAll(data, Date.now());
        if (out.failed.length) {
          showNotice("Some panels could not refresh (" + out.failed.join(", ") +
            ") — showing the last cached values for those. Wait a minute and press Refresh.");
        }
        btn.disabled = false;
      })
      .catch(function (err) {
        var stale = readCache();
        if (stale && stale.data) {
          renderAll(stale.data, stale.savedAt);
          showNotice("Live data could not be refreshed (" +
            (err && err.message === "rate-limit"
              ? "CoinGecko Demo API rate limit — free tier allows roughly 5–15 calls/min"
              : "network/API error") +
            "). Showing cached data from " + new Date(stale.savedAt).toLocaleTimeString() +
            ". Wait a minute and press Refresh.");
        } else {
          showNotice("Could not load data from CoinGecko (" +
            (err && err.message === "rate-limit"
              ? "Demo API rate limit reached — wait a minute and retry"
              : "network/API error") +
            "). Check your connection and press Refresh.");
        }
        btn.disabled = false;
      });
  }

  document.getElementById("refresh-btn").addEventListener("click", function () { load(true); });
  load(false);
})();
