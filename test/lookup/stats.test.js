// Lookup counters (src/lookup/stats.js) and the two places that record
// them: hamdata's broker and a scoreboard's own lookup queue.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const { createLookupStats, summarize, hourKey } = require('../../src/lookup/stats');
const { createLookupBroker } = require('../../hamdata/broker');
const { createLookupService } = require('../../src/lookup');

// In-memory stand-in for the lookup_stats table.
function memStore() {
  const m = new Map();
  return {
    m,
    bump: (hour, provider, kind) => { const k = `${hour}|${provider}|${kind}`; m.set(k, (m.get(k) || 0) + 1); },
    rows: (from) => [...m].map(([k, n]) => { const [hour, provider, kind] = k.split('|'); return { hour, provider, kind, n }; })
      .filter((r) => r.hour >= from),
    prune: (before) => { for (const k of m.keys()) if (k.split('|')[0] < before) m.delete(k); },
  };
}

const T = Date.parse('2026-11-28T21:30:00Z');
const H = 3600000;

describe('lookup stats', () => {
  it('buckets by UTC hour and sums each window', () => {
    const rows = [
      { hour: hourKey(T), provider: 'hamqth', kind: 'found', n: 5 },
      { hour: hourKey(T), provider: 'hamqth', kind: 'cache_hit', n: 9 },
      { hour: hourKey(T - 5 * H), provider: 'hamqth', kind: 'not_found', n: 2 },
      { hour: hourKey(T - 30 * H), provider: 'hamqth', kind: 'error', n: 1 },
      { hour: hourKey(T - 10 * 24 * H), provider: 'hamqth', kind: 'found', n: 100 },
      { hour: hourKey(T), provider: 'hamdata', kind: 'found', n: 3 },
    ];
    const [hd, hq] = summarize(rows, T);
    assert.equal(hd.provider, 'hamdata');
    assert.deepEqual(hq.this_hour, { requests: 5, found: 5, not_found: 0, errors: 0, cache_hits: 9 });
    assert.equal(hq.last_24h.requests, 7);
    assert.equal(hq.last_7d.requests, 8);
    assert.equal(hq.last_7d.errors, 1);
    assert.equal(hq.last_90d.requests, 108);
    assert.equal(hq.hourly.length, 48);
    assert.deepEqual(hq.hourly[47], { hour: '2026-11-28T21', requests: 5, cache_hits: 9 });
  });

  it('records through the store, prunes past 90 days, never throws', () => {
    const store = memStore();
    store.bump(hourKey(T - 100 * 24 * H), 'hamqth', 'found');
    const s = createLookupStats({ store, now: () => T });
    s.record('hamqth', 'found');
    s.record('hamqth', 'bogus'); // unknown kind: ignored
    assert.equal(store.m.size, 1);
    assert.equal(s.summary().providers[0].this_hour.found, 1);
    const broken = createLookupStats({ store: { bump() { throw new Error('db gone'); }, rows() { throw new Error('db gone'); }, prune() {} } });
    const err = console.error; console.error = () => {};
    try {
      broken.record('hamqth', 'found');
      assert.deepEqual(broken.summary().providers, []);
    } finally { console.error = err; }
  });

  it("hamdata's broker counts requests to HamQTH and cache hits", async () => {
    const store = memStore();
    const rows = new Map();
    const iso = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
    const broker = createLookupBroker({
      client: { lookup: async (c) => { if (c === 'BOOM') throw new Error('HamQTH down'); return { call: c, found: c !== 'NOPE' }; } },
      getCached: (c) => rows.get(c),
      cache: (call, data, source) => rows.set(call, { call, data: JSON.stringify(data), source, cached_at: iso(T) }),
      now: () => T, sleep: async () => {}, betweenMs: 0,
      lookupStats: createLookupStats({ store, now: () => T }),
    });
    await broker.get('K9CT');
    await broker.get('K9CT');
    await broker.get('NOPE');
    await assert.rejects(broker.get('BOOM'));
    const hq = broker.getStats().providers[0];
    assert.equal(hq.provider, 'hamqth');
    assert.deepEqual(hq.this_hour, { requests: 3, found: 1, not_found: 1, errors: 1, cache_hits: 1 });
  });

  it("a scoreboard counts its own asks under the provider it uses", async () => {
    const store = memStore();
    const stats = createLookupStats({ store, now: () => T });
    const cached = new Set(['K3LR']);
    const svc = createLookupService({
      emitter: new EventEmitter(),
      env: { LOOKUP_PROVIDER: 'hamqth', HAMQTH_USERNAME: 'u', HAMQTH_PASSWORD: 'p' },
      deps: {
        sleep: () => Promise.resolve(), betweenMs: 0, getQsos: () => [], stats,
        getCachedCallsign: (c) => (cached.has(c) ? { call: c, data: '{"found":true}', source: 'hamqth', cached_at: new Date().toISOString().slice(0, 19).replace('T', ' ') } : undefined),
        client: { lookup: async (c) => ({ call: c, found: true }) },
      },
    });
    svc.enqueue('W1AW');
    svc.enqueue('K3LR');
    await svc.idle();
    const p = svc.getStats().providers[0];
    assert.equal(p.provider, 'hamqth');
    assert.equal(p.this_hour.requests, 1);
    assert.equal(p.this_hour.cache_hits, 1);
  });
});
