export type MassUnit = 'g' | 'mg' | 'kg' | 'oz' | 'lb';
export type VolumeUnit = 'ml' | 'l' | 'tsp' | 'tbsp' | 'fl oz' | 'cup' | 'pint' | 'quart' | 'gallon';
export type StandardUnit = MassUnit | VolumeUnit;

const GRAMS_PER_MASS_UNIT: Record<MassUnit, number> = {
  mg: 0.001, g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237,
};

const ML_PER_VOLUME_UNIT: Record<VolumeUnit, number> = {
  ml: 1, l: 1000, tsp: 4.92892159375, tbsp: 14.78676478125, 'fl oz': 29.5735295625,
  cup: 236.5882365, pint: 473.176473, quart: 946.352946, gallon: 3785.411784,
};

const UNIT_ALIASES: Record<StandardUnit, readonly string[]> = {
  mg: ['mg', 'milligram', 'milligrams'],
  g: ['g', 'gr', 'gm', 'gram', 'grams'],
  kg: ['kg', 'kilo', 'kilos', 'kilogram', 'kilograms'],
  oz: ['oz', 'ounce', 'ounces'],
  lb: ['lb', 'lbs', 'pound', 'pounds'],
  ml: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'],
  l: ['l', 'liter', 'liters', 'litre', 'litres'],
  tsp: ['tsp', 'tsps', 'teaspoon', 'teaspoons'],
  tbsp: ['tbsp', 'tbsps', 'tbs', 'tablespoon', 'tablespoons'],
  'fl oz': ['fl oz', 'fluid ounce', 'fluid ounces'],
  cup: ['cup', 'cups', 'c'],
  pint: ['pint', 'pints', 'pt'],
  quart: ['quart', 'quarts', 'qt', 'qts'],
  gallon: ['gallon', 'gallons', 'gal'],
};

const UNIT_BY_ALIAS = new Map<string, StandardUnit>(
  (Object.keys(UNIT_ALIASES) as StandardUnit[]).flatMap((unit) =>
    UNIT_ALIASES[unit].map((alias) => [alias, unit] as const),
  ),
);

export function parseUnit(text: string): StandardUnit | null {
  const trimmed = text.trim().replace(/\./g, '').replace(/\s+/g, ' ');
  // Recipes distinguish these two by case alone.
  if (trimmed === 'T') return 'tbsp';
  if (trimmed === 't') return 'tsp';
  return UNIT_BY_ALIAS.get(trimmed.toLowerCase()) ?? null;
}

export function isMassUnit(unit: StandardUnit): unit is MassUnit {
  return unit in GRAMS_PER_MASS_UNIT;
}

/** Converts to grams or milliliters. */
export function toMetric(quantity: number, unit: StandardUnit): { quantity: number; unit: 'g' | 'ml' } {
  return isMassUnit(unit)
    ? { quantity: quantity * GRAMS_PER_MASS_UNIT[unit], unit: 'g' }
    : { quantity: quantity * ML_PER_VOLUME_UNIT[unit], unit: 'ml' };
}

export type Portion = { label: string; amount: number };
export type AmountBasis = 'g' | 'ml';

export type Measurable = {
  /** Nutrients are stored per 100 of this unit; portion amounts use it too. */
  basis: AmountBasis;
  densityGPerMl: number | null;
  portions: readonly Portion[];
};

export type AmountUnit =
  | { kind: 'standard'; unit: StandardUnit }
  | { kind: 'portion'; label: string };

/** Returns the amount in the food's basis unit, or `null` when it cannot be known. */
export function toBasisAmount(quantity: number, unit: AmountUnit, food: Measurable): number | null {
  if (unit.kind === 'portion') {
    const portion = food.portions.find((p) => p.label === unit.label);
    return portion ? quantity * portion.amount : null;
  }
  if (isMassUnit(unit.unit)) {
    const grams = quantity * GRAMS_PER_MASS_UNIT[unit.unit];
    if (food.basis === 'g') return grams;
    return food.densityGPerMl ? grams / food.densityGPerMl : null;
  }
  const ml = quantity * ML_PER_VOLUME_UNIT[unit.unit];
  if (food.basis === 'ml') return ml;
  return food.densityGPerMl ? ml * food.densityGPerMl : null;
}

export function availableUnits(food: Measurable): AmountUnit[] {
  const mass: StandardUnit[] = ['g', 'oz'];
  const volume: StandardUnit[] = ['ml', 'tsp', 'tbsp', 'cup', 'fl oz'];
  const canConvert = food.densityGPerMl !== null;
  const standard = [
    ...(food.basis === 'g' || canConvert ? mass : []),
    ...(food.basis === 'ml' || canConvert ? volume : []),
  ];
  return [
    ...food.portions.map((p): AmountUnit => ({ kind: 'portion', label: p.label })),
    ...standard.map((unit): AmountUnit => ({ kind: 'standard', unit })),
  ];
}

export function unitLabel(unit: AmountUnit): string {
  return unit.kind === 'portion' ? unit.label : unit.unit;
}

/** Derives density from portions such as "1 cup" = 244 g. */
export function densityFromPortions(portions: readonly Portion[]): number | null {
  for (const portion of portions) {
    const parsed = /^([\d.]+)\s+(fl oz|[a-z]+)\b/i.exec(portion.label);
    if (!parsed) continue;
    const unit = parseUnit(parsed[2]);
    if (unit === null || isMassUnit(unit)) continue;
    const ml = Number(parsed[1]) * ML_PER_VOLUME_UNIT[unit];
    if (ml > 0 && portion.amount > 0) return portion.amount / ml;
  }
  return null;
}
