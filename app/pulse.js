/* Solana Daily Pulse — pure data logic (no DOM, no fetch).
   Kept separate so it can be unit-tested in Node against real API samples.
   Every number shown on the page comes from a live CoinGecko response
   passed through these functions; nothing here invents figures. */
(function (root) {
  "use strict";

  var STABLE_SYMBOLS = new Set(["usdt", "usdc", "dai", "usde", "fdusd", "tusd", "usdp", "pyusd", "usdd", "gusd", "frax"]);

  /* The pool endpoints (GeckoTerminal) return some numbers as strings
     (e.g. volume_usd.h24, price_change_percentage.h24), so every
     formatter coerces with Number() first. */
  function num(n) {
    var v = Number(n);
    return isFinite(v) ? v : null;
  }

  function fmtUsd(n, digits) {
    n = num(n);
    if (n === null) return "—";
    var d = digits === undefined ? 2 : digits;
    if (Math.abs(n) >= 1e12) return "$" + (n / 1e12).toFixed(2) + "T";
    if (Math.abs(n) >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (Math.abs(n) >= 1e3) return "$" + (n / 1e3).toFixed(2) + "K";
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function fmtPrice(n) {
    n = num(n);
    if (n === null) return "—";
    if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
    if (n >= 1) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return "$" + n.toFixed(4);
  }

  function fmtPct(n) {
    n = num(n);
    if (n === null) return "—";
    return (n >= 0 ? "+" : "") + n.toFixed(1) + "%";
  }

  function pctClass(n) {
    n = num(n);
    if (n === null) return "";
    return n >= 0 ? "up" : "down";
  }

  function hoursAgo(iso, nowMs) {
    var t = Date.parse(iso);
    if (isNaN(t)) return "—";
    var h = (nowMs - t) / 3600000;
    if (h < 1) return Math.max(1, Math.round(h * 60)) + "m ago";
    if (h < 24) return h.toFixed(1).replace(/\.0$/, "") + "h ago";
    return (h / 24).toFixed(1).replace(/\.0$/, "") + "d ago";
  }

  /* --- Panel 1: gainers & losers (Solana ecosystem, 24h) ---------------- */
  function movers(markets) {
    var list = (markets || []).filter(function (c) {
      return c && !STABLE_SYMBOLS.has(String(c.symbol || "").toLowerCase()) &&
        typeof c.price_change_percentage_24h === "number";
    });
    var sorted = list.slice().sort(function (a, b) {
      return b.price_change_percentage_24h - a.price_change_percentage_24h;
    });
    return {
      gainers: sorted.slice(0, 5),
      losers: sorted.slice(-5).reverse()
    };
  }

  /* Pool objects arrive in JSON:API shape from GeckoTerminal (same format
     as CoinGecko's onchain API). The DEX name lives in
     relationships.dex.data.id, not in attributes — carry it onto the
     attributes object as dex_id so renderers can use it directly. */
  function poolAttrs(p) {
    var a = (p && p.attributes) || {};
    if (!a.dex_id && p && p.relationships && p.relationships.dex &&
        p.relationships.dex.data && p.relationships.dex.data.id) {
      a = Object.assign({}, a, { dex_id: p.relationships.dex.data.id });
    }
    return a;
  }

  /* --- Panel 2: trending pools, ranked by 24h volume --------------------- */
  function trendingPools(data) {
    var pools = (data && data.data) || [];
    return pools
      .map(poolAttrs)
      .filter(function (a) { return a.name; })
      .sort(function (a, b) {
        return (Number((b.volume_usd || {}).h24) || 0) - (Number((a.volume_usd || {}).h24) || 0);
      })
      .slice(0, 8);
  }

  /* --- Panel 3: pools created in the last 24h ---------------------------- */
  function newPools(data, nowMs) {
    var pools = (data && data.data) || [];
    var cutoff = nowMs - 24 * 3600 * 1000;
    return pools
      .map(poolAttrs)
      .filter(function (a) { return a.pool_created_at && Date.parse(a.pool_created_at) >= cutoff; })
      .sort(function (a, b) { return Date.parse(b.pool_created_at) - Date.parse(a.pool_created_at); })
      .slice(0, 8);
  }

  /* --- Panel 5: rule-based daily note ------------------------------------
     Only states what the data shows. No causal claims ("because of X"),
     no price predictions, no invented reasons. */
  function dailyNote(input, nowMs) {
    var mv = movers(input.markets || []);
    var trend = trendingPools(input.trending || []);
    var fresh = newPools(input.newPools || [], nowMs);
    var price = input.price || {};
    var sol = price.solana || {};
    var btc = price.bitcoin || {};
    var eth = price.ethereum || {};
    var global = (input.globalData && input.globalData.data) || {};

    var dateStr = new Date(nowMs).toLocaleDateString("en-US", {
      weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC"
    });

    var lines = [];
    var bullets = [];

    var solChg = sol.usd_24h_change;
    var solDir = (typeof solChg === "number" && solChg >= 0) ? "up" : "down";
    var headline = "SOL is " + solDir + " " + fmtPct(solChg) + " in the last 24 hours, trading at " + fmtPrice(sol.usd) + ".";
    if (typeof btc.usd_24h_change === "number" && typeof eth.usd_24h_change === "number") {
      headline += " Bitcoin is " + fmtPct(btc.usd_24h_change) + " and Ethereum " + fmtPct(eth.usd_24h_change) + " over the same period.";
    }
    lines.push(headline);

    if (typeof global.total_market_cap === "object" && global.total_market_cap) {
      var mcapChg = global.market_cap_change_percentage_24h_usd;
      lines.push("The total crypto market cap is " + fmtUsd(global.total_market_cap.usd, 0) +
        (typeof mcapChg === "number" ? " (" + fmtPct(mcapChg) + " in 24h)" : "") +
        (global.market_cap_percentage && typeof global.market_cap_percentage.btc === "number"
          ? ", with Bitcoin dominance at " + global.market_cap_percentage.btc.toFixed(1) + "%." : "."));
    }

    if (mv.gainers.length && mv.gainers[0].price_change_percentage_24h > 0) {
      var g = mv.gainers[0];
      bullets.push("Biggest Solana gainer: " + g.name + " (" + String(g.symbol).toUpperCase() + ") " +
        fmtPct(g.price_change_percentage_24h) + " in 24h, now " + fmtPrice(g.current_price) +
        ", market cap " + fmtUsd(g.market_cap, 0) + ".");
    }
    if (mv.losers.length && mv.losers[0].price_change_percentage_24h < 0) {
      var l = mv.losers[0];
      bullets.push("Biggest Solana loser: " + l.name + " (" + String(l.symbol).toUpperCase() + ") " +
        fmtPct(l.price_change_percentage_24h) + " in 24h, now " + fmtPrice(l.current_price) + ".");
    }
    if (trend.length) {
      var top = trend[0];
      var vol = (top.volume_usd || {}).h24;
      bullets.push("Most-traded trending Solana pool: " + top.name + " — " + fmtUsd(vol, 0) +
        " of 24h volume, price " + fmtPct((top.price_change_percentage || {}).h24) + " in 24h.");
    }
    if (fresh.length) {
      var f = fresh[0];
      bullets.push("Newest pool in the last 24h: " + f.name + ", created " + hoursAgo(f.pool_created_at, nowMs) +
        (f.reserve_in_usd ? " with " + fmtUsd(Number(f.reserve_in_usd), 0) + " in reserves." : "."));
      if (fresh.length > 1) {
        bullets.push(fresh.length + " new Solana pools appeared in the last 24 hours.");
      }
    } else {
      bullets.push("No new Solana pools were listed in the last 24 hours.");
    }

    return { dateStr: dateStr, lines: lines, bullets: bullets };
  }

  var api = {
    fmtUsd: fmtUsd, fmtPrice: fmtPrice, fmtPct: fmtPct, pctClass: pctClass,
    hoursAgo: hoursAgo, movers: movers, trendingPools: trendingPools,
    newPools: newPools, dailyNote: dailyNote
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Pulse = api;
})(typeof window !== "undefined" ? window : globalThis);
