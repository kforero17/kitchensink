/**
 * Builds assets/data/usda.db from USDA FoodData Central JSON downloads (public domain, CC0).
 * Usage: node scripts/build-food-db.mts <foundation.json> <sr_legacy.json> <survey.json>
 */
import { readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

type UsdaPortion = {
  amount?: number; value?: number; gramWeight: number; modifier?: string;
  portionDescription?: string; measureUnit?: { name: string };
};
type UsdaFood = {
  fdcId: number; description: string;
  foodNutrients: { nutrient: { id: number }; amount?: number }[];
  foodPortions?: UsdaPortion[];
};
type Portion = { label: string; amount: number };

const OUTPUT = fileURLToPath(new URL('../assets/data/usda.db', import.meta.url));
const ML_PER_UNIT: Record<string, number> = {
  cup: 236.5882365, tablespoon: 14.78676478, tbsp: 14.78676478, teaspoon: 4.92892159, tsp: 4.92892159, 'fl oz': 29.57352956,
};
// Honey and syrups are about 1.4; anything far above is a rounding error in the source.
const MAX_PLAUSIBLE_DENSITY = 1.6;
// Foundation foods report energy under Atwater ids instead of 1008.
const NUTRIENT_IDS = {
  kcal: [1008, 2048, 2047], protein: [1003], carbs: [1005], fat: [1004],
  fiber: [1079], sugar: [2000, 1063], saturatedFat: [1258], sodiumMg: [1093],
};

function portionLabel(portion: UsdaPortion): string | null {
  if (portion.portionDescription) {
    const isUnusable = /^(Quantity not specified|Guideline amount)/.test(portion.portionDescription);
    return isUnusable ? null : portion.portionDescription;
  }
  const unit = portion.measureUnit?.name;
  const words = [unit === 'undetermined' ? '' : unit, portion.modifier].filter(Boolean).join(', ');
  if (!words || words === 'RACC') return null;
  const amount = portion.amount ?? portion.value ?? 1;
  // USDA rounds some quarter cups down to 0.
  return amount > 0 ? `${amount} ${words}` : null;
}

function toPortions(food: UsdaFood): Portion[] {
  const byLabel = new Map<string, Portion>();
  for (const portion of food.foodPortions ?? []) {
    const label = portionLabel(portion);
    if (label && portion.gramWeight > 0 && !byLabel.has(label)) byLabel.set(label, { label, amount: portion.gramWeight });
  }
  return [...byLabel.values()];
}

/** Prefers a plain "1 cup" over "1 cup, chopped", whose density depends on preparation. */
function density(portions: Portion[]): number | null {
  const volumes = portions.flatMap(({ label, amount }) => {
    const match = /^([\d.]+) (fl oz|cup|tablespoon|tbsp|teaspoon|tsp)\b(.*)$/i.exec(label);
    // "1 cup, dry, yields" is the cooked weight of a dry cup, not a density.
    return match && !label.includes('yields') ? [{ gPerMl: amount / (Number(match[1]) * ML_PER_UNIT[match[2].toLowerCase()]), extra: match[3].length }] : [];
  });
  volumes.sort((a, b) => a.extra - b.extra);
  const gPerMl = volumes[0]?.gPerMl ?? null;
  return gPerMl !== null && gPerMl <= MAX_PLAUSIBLE_DENSITY ? gPerMl : null;
}

rmSync(OUTPUT, { force: true });
const db = new DatabaseSync(OUTPUT);
db.exec(`
  CREATE TABLE food (
    rowid INTEGER PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL, brand TEXT, source TEXT NOT NULL,
    source_id TEXT NOT NULL, basis TEXT NOT NULL, density_g_per_ml REAL, portions TEXT NOT NULL,
    nutrients TEXT NOT NULL
  );
  CREATE VIRTUAL TABLE food_search USING fts5 (name, content='food', content_rowid='rowid', tokenize='porter unicode61');
`);
const insert = db.prepare(`INSERT INTO food (id, name, source, source_id, basis, density_g_per_ml, portions, nutrients)
  VALUES (?, ?, 'usda', ?, 'g', ?, ?, ?)`);

const seen = new Set<string>();
let skipped = 0;
db.exec('BEGIN');
for (const path of process.argv.slice(2)) {
  const [foods] = Object.values(JSON.parse(readFileSync(path, 'utf8'))) as [UsdaFood[]];
  for (const food of foods.filter(Boolean)) {
    const amounts = new Map(food.foodNutrients.map((n) => [n.nutrient.id, n.amount]));
    const nutrients = Object.fromEntries(
      Object.entries(NUTRIENT_IDS).map(([key, ids]) => [
        key, ids.map((id) => amounts.get(id)).find((amount) => amount !== undefined) ?? null,
      ]),
    );
    const name = food.description.trim();
    const isUsable = [nutrients.kcal, nutrients.protein, nutrients.carbs, nutrients.fat].every((v) => v !== null);
    if (!isUsable || seen.has(name.toLowerCase())) {
      skipped++;
      continue;
    }
    seen.add(name.toLowerCase());
    const portions = toPortions(food);
    const sourceId = String(food.fdcId);
    insert.run(`usda:${sourceId}`, name, sourceId, density(portions), JSON.stringify(portions), JSON.stringify(nutrients));
  }
}
db.exec(`COMMIT; INSERT INTO food_search (food_search) VALUES ('rebuild'); INSERT INTO food_search (food_search) VALUES ('optimize'); VACUUM;`);
console.log(`${seen.size} foods written, ${skipped} skipped (missing energy or macros, or duplicate name)`);
db.close();
