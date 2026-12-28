-- whichpadel-accounts (D1). Apply once. The Pages functions also create these tables if they are missing.
-- Newsletter and finder alerts are stored only. Nothing here sends them.

CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  created TEXT NOT NULL,
  unsub TEXT -- random token in price-alert emails; stops all alerts
);

CREATE TABLE IF NOT EXISTS sessions(
  hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_tokens(
  hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires TEXT NOT NULL,
  alert TEXT -- JSON: the price alert this link switches on when clicked
);

-- One row per confirmed price alert. base = price it was set at, in the region's currency (NULL: first daily check fills it).
CREATE TABLE IF NOT EXISTS price_alerts(
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  slug TEXT NOT NULL,
  region TEXT NOT NULL,
  lang TEXT NOT NULL,
  base REAL,
  checked INTEGER NOT NULL DEFAULT 0, -- the daily check has seen it once
  sent_price REAL,
  sent_at TEXT,
  created TEXT NOT NULL,
  PRIMARY KEY(user_id, kind, slug)
);

-- One row per daily alert check (email-send/): counts only.
CREATE TABLE IF NOT EXISTS alert_runs(
  at TEXT NOT NULL,
  mode TEXT NOT NULL,
  alerts INTEGER NOT NULL,
  priced INTEGER NOT NULL,
  due INTEGER NOT NULL,
  sent INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS saved(
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  slug TEXT NOT NULL,
  created TEXT NOT NULL,
  alert INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, kind, slug)
);

CREATE TABLE IF NOT EXISTS newsletter(
  email TEXT PRIMARY KEY,
  source TEXT,
  page TEXT,
  lang TEXT,
  country TEXT,
  consent INTEGER NOT NULL,
  consent_at TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS finder_alerts(
  email TEXT NOT NULL,
  racket TEXT NOT NULL,
  lang TEXT,
  country TEXT,
  price INTEGER,
  cur TEXT,
  answers TEXT,
  consent_at TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL,
  PRIMARY KEY(email, racket)
);
