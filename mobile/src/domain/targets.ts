import { kcalFromMacros } from './nutrients';

export type SexForFormula = 'male' | 'female' | 'unspecified';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very' | 'extra';

export type BodyStats = {
  sex: SexForFormula;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  /** Negative to lose, positive to gain. */
  weeklyChangeKg: number;
};

export type DailyTarget = { kcal: number; protein: number; carbs: number; fat: number };

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, very: 1.725, extra: 1.9,
};

const SEX_OFFSET: Record<SexForFormula, number> = { male: 5, female: -161, unspecified: -78 };
const LOW_KCAL_THRESHOLD: Record<SexForFormula, number> = { male: 1500, female: 1200, unspecified: 1500 };
const KCAL_PER_KG_BODY_WEIGHT = 7700;
const PROTEIN_G_PER_KG = 1.6;
const FAT_SHARE_OF_KCAL = 0.3;

/** Mifflin-St Jeor resting energy times activity. */
export function estimateMaintenanceKcal(stats: BodyStats): number {
  const resting =
    10 * stats.weightKg + 6.25 * stats.heightCm - 5 * stats.ageYears + SEX_OFFSET[stats.sex];
  return resting * ACTIVITY_FACTORS[stats.activity];
}

export function suggestTarget(stats: BodyStats): DailyTarget {
  const dailyChange = (stats.weeklyChangeKg * KCAL_PER_KG_BODY_WEIGHT) / 7;
  const kcal = Math.max(LOW_KCAL_THRESHOLD[stats.sex], estimateMaintenanceKcal(stats) + dailyChange);
  const protein = stats.weightKg * PROTEIN_G_PER_KG;
  const fat = (kcal * FAT_SHARE_OF_KCAL) / 9;
  const carbs = Math.max(0, (kcal - kcalFromMacros(protein, 0, fat)) / 4);
  return {
    kcal: Math.round(kcal / 10) * 10,
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
  };
}

export function isLowCalorieTarget(kcal: number, sex: SexForFormula): boolean {
  return kcal < LOW_KCAL_THRESHOLD[sex];
}
