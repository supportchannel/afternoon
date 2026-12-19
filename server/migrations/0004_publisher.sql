CREATE TABLE IF NOT EXISTS publisher_installation_states (
  state_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_publisher_installation_states_expiry
  ON publisher_installation_states(expires_at);

CREATE TABLE IF NOT EXISTS publisher_installations (
  installation_id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  github_account_id INTEGER NOT NULL,
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL,
  repository_selection TEXT NOT NULL DEFAULT 'selected',
  permissions_json TEXT NOT NULL DEFAULT '{}',
  suspended_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_publisher_installations_user
  ON publisher_installations(user_id);

CREATE TABLE IF NOT EXISTS publisher_repositories (
  repository_id INTEGER PRIMARY KEY,
  installation_id INTEGER NOT NULL REFERENCES publisher_installations(installation_id) ON DELETE CASCADE,
  owner_login TEXT NOT NULL,
  full_name TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  default_branch TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  pushed_at TEXT,
  last_event_at INTEGER,
  last_event_type TEXT,
  latest_release_tag TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_publisher_repositories_installation
  ON publisher_repositories(installation_id);

CREATE INDEX IF NOT EXISTS idx_publisher_repositories_full_name
  ON publisher_repositories(full_name);

CREATE TABLE IF NOT EXISTS publisher_webhook_deliveries (
  delivery_id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  action TEXT,
  installation_id INTEGER,
  repository_id INTEGER,
  received_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_publisher_webhook_deliveries_received
  ON publisher_webhook_deliveries(received_at);
