// The tables. Each visitor gets their own shop, so nobody can see or change another visitor's stock.
// The database enforces the important rules too: stock can't go below 0 and names can't repeat.
export default [
  `CREATE TABLE IF NOT EXISTS shops (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS shops_by_age ON shops (created_at)`,

  `CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY,
    shop_id TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('manager', 'staff')),
    UNIQUE (shop_id, role)
  )`,

  // Only a hash of each sign-in token is kept, so reading this table doesn't let anyone sign in.
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_by_person ON sessions (person_id)`,

  `CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    shop_id TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    quantity INTEGER NOT NULL CHECK (quantity >= 0),
    reorder_at INTEGER NOT NULL CHECK (reorder_at >= 0),
    added_at INTEGER NOT NULL,
    removed_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS products_by_shop ON products (shop_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS one_product_per_name ON products (shop_id, name) WHERE removed_at IS NULL`,

  // Rows are only ever added here, so the history explains every number.
  `CREATE TABLE IF NOT EXISTS changes (
    id INTEGER PRIMARY KEY,
    shop_id TEXT NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    change INTEGER NOT NULL,
    after INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS changes_by_shop ON changes (shop_id, id)`,
  `CREATE INDEX IF NOT EXISTS changes_by_product ON changes (product_id, type, at)`,
  `CREATE INDEX IF NOT EXISTS changes_by_person ON changes (person_id)`,
];
