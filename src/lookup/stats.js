// How many callsign lookups went to each provider (HamQTH today, any future
// one by name), counted per UTC hour in the lookup_stats table
// (migrations/007_lookup_stats.sql). CJ, 2026-11-28: "how many hits are
// hitting the callsign lookup provider".
//
// Two places record:
//   - hamdata's broker (hamdata/broker.js): the box's real requests to
//     HamQTH for every scoreboard on it, plus the ones its shared cache
//     answered without asking.
//   - a scoreboard's own lookup queue (src/lookup/index.js): its requests
//     to whatever it uses -- 'hamqth' direct on a standalone install, or
//     'hamdata' on a tenant box (where hamdata does the real asking).
//
// Kinds: found / not_found / error are requests made; cache_hit is one
// answered from the cache with no request. Counting never throws -- a
// stats failure must not stop a lookup.

const KINDS = ['found', 'not_found', 'error', 'cache_hit'];
const RETAIN_DAYS = 90;
const HOUR_MS = 3600000;

// 'YYYY-MM-DDTHH' (UTC) for a ms timestamp.
function hourKey(ms) {
  return new Date(ms).toISOString().slice(0, 13);
}

function emptyCounts() {
  return { requests: 0, found: 0, not_found: 0, errors: 0, cache_hits: 0 };
}

function add(counts, kind, n) {
  if (kind === 'cache_hit') counts.cache_hits += n;
  else {
    counts.requests += n;
    if (kind === 'found') counts.found += n;
    else if (kind === 'not_found') counts.not_found += n;
    else if (kind === 'error') counts.errors += n;
  }
}

// rows: [{ hour, provider, kind, n }] -> one summary per provider:
//   { provider, this_hour, last_24h, last_7d, last_90d, hourly }
// Each window is emptyCounts()'s shape. last_24h is the current hour and
// the 23 before it. hourly: the last 48 hours, oldest first,
// { hour, requests, cache_hits } (zeros included, for a chart).
function summarize(rows, nowMs) {
  const now = hourKey(nowMs);
  const from24 = hourKey(nowMs - 23 * HOUR_MS);
  const from7d = hourKey(nowMs - (7 * 24 - 1) * HOUR_MS);
  const hours48 = Array.from({ length: 48 }, (_, i) => hourKey(nowMs - (47 - i) * HOUR_MS));
  const byProvider = new Map();
  for (const r of rows) {
    let p = byProvider.get(r.provider);
    if (!p) {
      p = {
        provider: r.provider,
        this_hour: emptyCounts(), last_24h: emptyCounts(), last_7d: emptyCounts(), last_90d: emptyCounts(),
        hourly: new Map(hours48.map((h) => [h, { hour: h, requests: 0, cache_hits: 0 }])),
      };
      byProvider.set(r.provider, p);
    }
    add(p.last_90d, r.kind, r.n);
    if (r.hour >= from7d) add(p.last_7d, r.kind, r.n);
    if (r.hour >= from24) add(p.last_24h, r.kind, r.n);
    if (r.hour === now) add(p.this_hour, r.kind, r.n);
    const h = p.hourly.get(r.hour);
    if (h) {
      if (r.kind === 'cache_hit') h.cache_hits += r.n;
      else h.requests += r.n;
    }
  }
  return [...byProvider.values()]
    .map((p) => ({ ...p, hourly: [...p.hourly.values()] }))
    .sort((a, b) => a.provider.localeCompare(b.provider));
}

// store: { bump(hour, provider, kind), rows(fromHour), prune(beforeHour) }
// -- src/db/queries.js's bumpLookupStat / getLookupStats / pruneLookupStats.
function createLookupStats({ store, now = Date.now } = {}) {
  let prunedHour = null;

  function record(provider, kind) {
    if (!store || !provider || !KINDS.includes(kind)) return;
    const t = now();
    try {
      store.bump(hourKey(t), String(provider), kind);
      // Once an hour, drop anything past the retention window.
      const h = hourKey(t);
      if (h !== prunedHour) {
        prunedHour = h;
        store.prune(hourKey(t - RETAIN_DAYS * 24 * HOUR_MS));
      }
    } catch (err) {
      console.error(`lookup stats: ${err.message}`);
    }
  }

  // -> { providers: [summary...], generated_at }
  function summary() {
    const t = now();
    let rows = [];
    try { rows = store ? store.rows(hourKey(t - RETAIN_DAYS * 24 * HOUR_MS)) : []; } catch (err) {
      console.error(`lookup stats: ${err.message}`);
    }
    return { providers: summarize(rows, t), generated_at: new Date(t).toISOString() };
  }

  return { record, summary };
}

// The store backed by this process's SQLite (scoreboard or hamdata).
function dbStatsStore() {
  const q = require('../db/queries');
  return { bump: q.bumpLookupStat, rows: q.getLookupStats, prune: q.pruneLookupStats };
}

// A result record -> its kind.
function resultKind(rec) {
  return rec && rec.found ? 'found' : 'not_found';
}

module.exports = { createLookupStats, dbStatsStore, summarize, hourKey, resultKind, KINDS };
