// Tenant mode: this instance is one club's scoreboard on a shared VPS
// (ops repo CLAUDE.md Section 23), not a station's own install.
//
// CONTESTPULSE_TENANT=<call> switches it on; CONTESTPULSE_TENANT_NAME is an
// optional display name ("K9CT Contest Club") for operators' tooling
// (contestscore-tenant list, the ops dashboard) -- the public page header
// stays "ContestPulse"; the station call already shows in the score panel.
// Read from env on every call, same as /api/features. The older
// CONTESTSCORE_* names still work (src/envname.js); tenant.env files on the
// box still use them.
//
// What tenant mode changes (and nothing else):
//  * server.js refuses to start without CONTESTPULSE_API_TOKEN (the club's
//    own token) or without HAMDATA_URL. The Admin page stays available --
//    each club resets its own contest data and switches its own lookups
//    on/off (CJ, 2026-10-09) -- and every admin action needs that token, so
//    a hosted instance can never run with its admin actions open.
//  * no UDP sockets (src/udp/index.js) -- data only arrives over
//    ContestPulse's authenticated HTTPS ingest.
//  * GET /api/features carries { tenant: { call, name } }.

// 3-32 letters, digits and hyphens, not first or last (wt2p-w6 for WT2P/W6,
// dl1abc-ok3, rs100ana): it is also a DNS label (<id>-score.<domain>, at most
// 63 characters) and a systemd instance name.
const { envVar } = require('./envname');

const CALL_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/i;

function getTenant(env = process.env) {
  const raw = String(envVar('TENANT', env) || '').trim();
  if (!raw) return null;
  if (!CALL_RE.test(raw)) throw new Error(`CONTESTPULSE_TENANT "${raw}" is not a callsign-like id (3-32 letters, digits or hyphens; no hyphen first or last)`);
  const call = raw.toUpperCase();
  const name = String(envVar('TENANT_NAME', env) || '').trim() || call;
  return { call, name };
}

module.exports = { getTenant };
