import type { Database } from './database';

/** Append only: a shipped migration must never change. */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE food (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    brand TEXT,
    source TEXT NOT NULL CHECK (source IN ('usda', 'openfoodfacts', 'custom')),
    source_id TEXT,
    basis TEXT NOT NULL CHECK (basis IN ('g', 'ml')),
    density_g_per_ml REAL,
    portions TEXT NOT NULL,
    nutrients TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX food_source ON food (source, source_id) WHERE source_id IS NOT NULL;

  CREATE TABLE food_barcode (
    barcode TEXT PRIMARY KEY,
    food_id TEXT NOT NULL REFERENCES food (id) ON DELETE CASCADE
  );

  CREATE TABLE log_entry (
    id TEXT PRIMARY KEY,
    local_date TEXT NOT NULL,
    slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
    food_id TEXT REFERENCES food (id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit TEXT,
    nutrients TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX log_entry_date ON log_entry (local_date);
  CREATE INDEX log_entry_food ON log_entry (food_id, created_at);

  CREATE TABLE nutrition_target (
    effective_from TEXT PRIMARY KEY,
    kcal REAL NOT NULL, protein REAL NOT NULL, carbs REAL NOT NULL, fat REAL NOT NULL
  );

  CREATE TABLE weight_entry (
    local_date TEXT PRIMARY KEY,
    weight_kg REAL NOT NULL CHECK (weight_kg > 0),
    source TEXT NOT NULL CHECK (source IN ('manual', 'health'))
  );

  CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  `
  CREATE TABLE recipe (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source_url TEXT UNIQUE,
    author TEXT,
    image_url TEXT,
    total_minutes REAL,
    servings REAL CHECK (servings > 0),
    steps TEXT NOT NULL,
    page_nutrients TEXT,
    page_servings REAL CHECK (page_servings > 0),
    nutrition_source TEXT NOT NULL CHECK (nutrition_source IN ('page', 'ingredients')),
    created_at TEXT NOT NULL
  );

  -- food_id has no foreign key because the food may exist only in the bundled USDA database.
  CREATE TABLE recipe_ingredient (
    recipe_id TEXT NOT NULL REFERENCES recipe (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    text TEXT NOT NULL,
    food_id TEXT,
    amount REAL CHECK (amount >= 0),
    match TEXT NOT NULL CHECK (match IN ('known', 'guess', 'yours', 'skipped', 'missing')),
    PRIMARY KEY (recipe_id, position)
  );

  CREATE TABLE ingredient_mapping (ingredient TEXT PRIMARY KEY, food_id TEXT NOT NULL);
  `,
  `
  -- Amounts are in the food's basis unit. The unit is only for display, and unit_amount is how much one of it holds.
  CREATE TABLE inventory_lot (
    id TEXT PRIMARY KEY,
    food_id TEXT NOT NULL REFERENCES food (id),
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    unit_amount REAL NOT NULL CHECK (unit_amount > 0)
  );

  -- One action by the user, which is undone as a whole. AUTOINCREMENT keeps an undone id from being used again.
  CREATE TABLE inventory_change (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Stock is the sum of amount. location is set only when the event also sets where the lot is kept and expires_on.
  CREATE TABLE inventory_event (
    change_id INTEGER NOT NULL REFERENCES inventory_change (id) ON DELETE CASCADE,
    lot_id TEXT NOT NULL REFERENCES inventory_lot (id) ON DELETE CASCADE,
    amount REAL NOT NULL,
    location TEXT CHECK (location IN ('fridge', 'freezer', 'pantry')),
    expires_on TEXT,
    PRIMARY KEY (change_id, lot_id)
  );
  CREATE INDEX inventory_event_lot ON inventory_event (lot_id, change_id);
  `,
  `
  -- servings is how much will be cooked, not how much will be eaten.
  CREATE TABLE plan_entry (
    id TEXT PRIMARY KEY,
    local_date TEXT NOT NULL,
    slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
    recipe_id TEXT NOT NULL REFERENCES recipe (id) ON DELETE CASCADE,
    servings REAL NOT NULL CHECK (servings > 0)
  );
  CREATE INDEX plan_entry_date ON plan_entry (local_date);

  -- Only what was added by hand. The rest of the list is worked out from the plan and the pantry.
  -- change_id is the purchase, so undoing it puts the item back. done_on is for things that are not kept in the pantry.
  CREATE TABLE grocery_item (
    id TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    change_id INTEGER REFERENCES inventory_change (id) ON DELETE SET NULL,
    done_on TEXT
  );

  -- Planned ingredients not to buy: up to this amount and date, or always when through_date is NULL.
  CREATE TABLE grocery_skip (
    item_key TEXT PRIMARY KEY,
    amount REAL NOT NULL,
    through_date TEXT
  );
  `,
  `
  -- A leftover is measured in servings of its own archived food, which keeps the nutrients from when it was cooked.
  ALTER TABLE inventory_lot ADD COLUMN is_leftover INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE inventory_change ADD COLUMN title TEXT;

  -- Undoing the change also takes the meal out of the diary, and makes the planned meal uncooked again.
  ALTER TABLE log_entry ADD COLUMN change_id INTEGER REFERENCES inventory_change (id) ON DELETE CASCADE;
  ALTER TABLE plan_entry ADD COLUMN cooked_change_id INTEGER REFERENCES inventory_change (id) ON DELETE SET NULL;
  `,
  `
  -- Foods and texts a person has confirmed to be free of something they avoid.
  CREATE TABLE dietary_check (key TEXT NOT NULL, trait TEXT NOT NULL, PRIMARY KEY (key, trait));
  `,
  `
  -- portion is how much of it you will eat at this meal. leftover_of is the planned meal that is cooked for this one too.
  -- A leftover meal is not cooked, so its servings equal its portion and cooked_change_id is the change that ate it.
  ALTER TABLE plan_entry ADD COLUMN portion REAL CHECK (portion > 0);
  ALTER TABLE plan_entry ADD COLUMN leftover_of TEXT REFERENCES plan_entry (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;
  CREATE INDEX plan_entry_leftover_of ON plan_entry (leftover_of);

  -- The meals a recipe suits, as a JSON list. NULL means it is worked out from the title.
  ALTER TABLE recipe ADD COLUMN meals TEXT;
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Database): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  if (current > SCHEMA_VERSION) {
    throw new Error(`Database version ${current} is newer than this app supports (${SCHEMA_VERSION}).`);
  }
  for (let version = current; version < SCHEMA_VERSION; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
