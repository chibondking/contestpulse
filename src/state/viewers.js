// Counts who is watching this scoreboard right now: one per open socket.io
// connection, which every live page opens (board, map TV, charts, stats)
// plus the TUI. Read by GET /api/health for the ops dashboard.
//
// It counts connections (tabs), not people: one person with the board and
// the map open is two, a TV in the shack is one. No address or identity is
// kept -- only counts.
//
// `peak_5m` is the most connections open at once in the last five minutes,
// so a monitor that samples once a minute still sees a burst between reads.
// It's a rolling window rather than "since the last read" so any number of
// readers can call snapshot() without resetting each other.
//
// In-memory only, like bridgeStatus: a restart drops every socket anyway.

// Page names a client may send in its handshake (`io({ query: { page } })`).
// Anything else -- an old cached page, a hand-rolled client -- is counted as
// "other", so a client can't add arbitrary keys to the health response.
const PAGES = new Set(['board', 'map', 'charts', 'stats', 'tui']);
const WINDOW_MS = 5 * 60000;
const BUCKET_MS = 60000;

let byPage = new Map();
let count = 0;
// [{ start: <ms epoch, minute-aligned>, max: <most open in that minute> }]
let buckets = [];
let now = () => Date.now();

function pageName(raw) {
  const p = Array.isArray(raw) ? raw[0] : raw;
  return typeof p === 'string' && PAGES.has(p) ? p : 'other';
}

function prune(t) {
  const oldest = t - WINDOW_MS;
  while (buckets.length && buckets[0].start + BUCKET_MS <= oldest) buckets.shift();
}

// Records the current count in this minute's bucket.
function mark() {
  const t = now();
  const start = Math.floor(t / BUCKET_MS) * BUCKET_MS;
  const last = buckets[buckets.length - 1];
  if (last && last.start === start) last.max = Math.max(last.max, count);
  else buckets.push({ start, max: count });
  prune(t);
}

// A socket connected; returns the page name it was counted under, which
// the caller hands back to leave() on disconnect.
function join(rawPage) {
  const page = pageName(rawPage);
  count += 1;
  byPage.set(page, (byPage.get(page) || 0) + 1);
  mark();
  return page;
}

function leave(page) {
  const n = byPage.get(page) || 0;
  if (n <= 0) return;
  count -= 1;
  if (n === 1) byPage.delete(page);
  else byPage.set(page, n - 1);
  mark();
}

// { now, peak_5m, by_page: { board: 3, map: 1 } } -- pages with nobody on
// them are left out.
function snapshot() {
  mark();
  const peak = buckets.reduce((m, b) => Math.max(m, b.max), count);
  const pages = {};
  for (const [p, n] of [...byPage.entries()].sort()) pages[p] = n;
  return { now: count, peak_5m: peak, by_page: pages };
}

function resetForTests(clock) {
  byPage = new Map();
  count = 0;
  buckets = [];
  now = clock || (() => Date.now());
}

module.exports = { join, leave, snapshot, pageName, resetForTests, PAGES, WINDOW_MS };
