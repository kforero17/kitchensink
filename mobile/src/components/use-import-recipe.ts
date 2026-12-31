import { randomUUID } from 'expo-crypto';
import { useCallback } from 'react';

import { findRecipeIdByUrl, matchIngredients, saveRecipe } from '@/db/recipes';
import { mealsFromCategories } from '@/domain/recipe-meals';
import { useData } from '@/providers/data-provider';
import { fetchRecipe, findRecipeUrl } from '@/services/recipe-import';

/** Saves the recipe on a page and returns its id, or the id it already has if it was added before. */
export function useImportRecipe(): (link: string) => Promise<string> {
  const { db, usda, write } = useData();
  return useCallback(async (link) => {
    const url = findRecipeUrl(link);
    if (!url) throw new Error('Paste the link to a recipe page.');
    const existingId = await findRecipeIdByUrl(db, url);
    if (existingId) return existingId;

    const page = await fetchRecipe(url);
    const id = randomUUID();
    const ingredients = await matchIngredients({ db, usda }, page.ingredients);
    await write((database) => saveRecipe(database, {
      id, title: page.title, sourceUrl: url, author: page.author, imageUrl: page.imageUrl, totalMinutes: page.totalMinutes,
      servings: page.servings, steps: page.steps, pageNutrients: page.nutrients, pageServings: page.servings,
      nutritionSource: page.nutrients ? 'page' : 'ingredients', meals: mealsFromCategories(page.categories), ingredients,
    }));
    return id;
  }, [db, usda, write]);
}
