CREATE TABLE IF NOT EXISTS daily_heartbeats (
  utc_day TEXT NOT NULL,
  daily_install_hash TEXT NOT NULL,
  app_version TEXT NOT NULL,
  os TEXT NOT NULL,
  arch TEXT NOT NULL,
  PRIMARY KEY (utc_day, daily_install_hash)
);

CREATE INDEX IF NOT EXISTS idx_daily_heartbeats_day
  ON daily_heartbeats (utc_day);
