// The project is ContestPulse, so its settings are CONTESTPULSE_*. It used
// to be called contestscore, and every install and tenant.env out there
// sets CONTESTSCORE_*, so the old name still works: the new one wins when
// both are set.
function envVar(name, env = process.env) {
  const v = env[`CONTESTPULSE_${name}`];
  return v !== undefined && v !== '' ? v : env[`CONTESTSCORE_${name}`];
}

module.exports = { envVar };
