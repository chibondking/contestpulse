const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { envVar } = require('../../src/envname');
const { getTenant } = require('../../src/tenant');

describe('envVar: CONTESTPULSE_* with CONTESTSCORE_* as the fallback', () => {
  it('reads the new name', () => {
    assert.equal(envVar('API_TOKEN', { CONTESTPULSE_API_TOKEN: 'new' }), 'new');
  });
  it('falls back to the old name, so existing installs keep working', () => {
    assert.equal(envVar('API_TOKEN', { CONTESTSCORE_API_TOKEN: 'old' }), 'old');
  });
  it('prefers the new name when both are set', () => {
    assert.equal(envVar('API_TOKEN', { CONTESTPULSE_API_TOKEN: 'new', CONTESTSCORE_API_TOKEN: 'old' }), 'new');
  });
  it('treats an empty new name as unset', () => {
    assert.equal(envVar('API_TOKEN', { CONTESTPULSE_API_TOKEN: '', CONTESTSCORE_API_TOKEN: 'old' }), 'old');
  });
  it('is undefined when neither is set', () => {
    assert.equal(envVar('API_TOKEN', {}), undefined);
  });
  it('drives tenant mode under either name', () => {
    assert.deepEqual(getTenant({ CONTESTPULSE_TENANT: 'wt2p', CONTESTPULSE_TENANT_NAME: 'WT2P' }), { call: 'WT2P', name: 'WT2P' });
    assert.deepEqual(getTenant({ CONTESTSCORE_TENANT: 'nw8s' }), { call: 'NW8S', name: 'NW8S' });
  });
});
