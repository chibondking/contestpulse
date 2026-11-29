-- Callsign lookups counted per UTC hour, per provider (src/lookup/stats.js;
-- CJ, 2026-11-28: "how many hits are hitting the callsign lookup
-- provider"). `hour` is 'YYYY-MM-DDTHH'. `kind`: found / not_found / error
-- (requests that went to the provider) and cache_hit (answered from the
-- cache, no request). Pruned after 90 days; untouched by a log wipe.
CREATE TABLE IF NOT EXISTS lookup_stats (
  hour     TEXT    NOT NULL,
  provider TEXT    NOT NULL,
  kind     TEXT    NOT NULL,
  n        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hour, provider, kind)
);
