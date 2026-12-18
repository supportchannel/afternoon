CREATE TABLE IF NOT EXISTS packages (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  repository_url TEXT,
  repository_ref TEXT,
  repository_path TEXT,
  reviewed_at TEXT,
  verified_at TEXT,
  verified_github_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner, name)
);

CREATE TABLE IF NOT EXISTS versions (
  id TEXT PRIMARY KEY,
  package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  entry_url TEXT NOT NULL,
  integrity TEXT,
  license TEXT,
  source_commit TEXT,
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(package_id, version)
);

CREATE TABLE IF NOT EXISTS dependencies (
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  dependency_package_id TEXT NOT NULL REFERENCES packages(id),
  version_range TEXT NOT NULL,
  PRIMARY KEY(version_id, dependency_package_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  reviewer_github_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('approved', 'rejected')),
  reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_packages_visibility_name ON packages(visibility, name);
CREATE INDEX IF NOT EXISTS idx_versions_package_published ON versions(package_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_package_reviewed ON reviews(package_id, reviewed_at DESC);
