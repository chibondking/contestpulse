const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const viewers = require('../../src/state/viewers');

let t;
beforeEach(() => {
  t = Date.UTC(2026, 11, 2, 12, 0, 0);
  viewers.resetForTests(() => t);
});

describe('viewers', () => {
  it('is all zeros with nobody connected', () => {
    assert.deepEqual(viewers.snapshot(), { now: 0, peak_5m: 0, by_page: {} });
  });

  it('counts connections per page, and drops a page when it empties', () => {
    const a = viewers.join('board');
    viewers.join('board');
    const m = viewers.join('map');
    assert.deepEqual(viewers.snapshot().by_page, { board: 2, map: 1 });
    assert.equal(viewers.snapshot().now, 3);
    viewers.leave(m);
    viewers.leave(a);
    assert.deepEqual(viewers.snapshot(), { now: 1, peak_5m: 3, by_page: { board: 1 } });
  });

  it('counts an unknown, missing or array page as other', () => {
    assert.equal(viewers.join('<script>'), 'other');
    assert.equal(viewers.join(undefined), 'other');
    assert.equal(viewers.join(['map', 'x']), 'map');
    assert.deepEqual(viewers.snapshot().by_page, { map: 1, other: 2 });
  });

  it('ignores a leave with nothing to leave', () => {
    viewers.leave('board');
    assert.deepEqual(viewers.snapshot(), { now: 0, peak_5m: 0, by_page: {} });
  });

  it('keeps the peak for five minutes, then lets it go', () => {
    const pages = [1, 2, 3, 4].map(() => viewers.join('board'));
    pages.forEach((p) => viewers.leave(p));
    t += 4 * 60000;
    assert.equal(viewers.snapshot().peak_5m, 4);
    t += 2 * 60000;
    assert.equal(viewers.snapshot().peak_5m, 0);
  });

  it('reading does not reset the peak for the next reader', () => {
    viewers.leave(viewers.join('stats'));
    assert.equal(viewers.snapshot().peak_5m, 1);
    assert.equal(viewers.snapshot().peak_5m, 1);
  });
});
