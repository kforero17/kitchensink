import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking } from 'react-native';

import { Button, Card, CheckRow, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { loadPlanningData, type PlanningData } from '@/db/planning';
import { matchIngredients, saveRecipe } from '@/db/recipes';
import { toLocalDate, type LocalDate } from '@/domain/dates';
import { formatAmount } from '@/domain/format';
import { findCandidates } from '@/domain/planner';
import { describeNeeds, findNeeds, GROUP_LABELS, type MealGroup } from '@/domain/recipe-needs';
import { chosenNutrition } from '@/domain/recipe-nutrition';
import type { DailyTarget } from '@/domain/targets';
import { useData, useQuery } from '@/providers/data-provider';
import { findNewRecipes, type FoundRecipe, type FoundRecipes } from '@/services/find-new-recipes';
import { fetchRecipe } from '@/services/recipe-import';
import { getRecipeSearchKey, searchRecipes } from '@/services/recipe-search';

export default function RecipeFillScreen() {
  const { start } = useLocalSearchParams<{ start: LocalDate }>();
  const today = toLocalDate(new Date());
  const { data, error } = useQuery(useCallback((databases) => loadPlanningData(databases, today), [today]));
  if (error) return <Screen><Notice>{`Couldn’t load your recipes: ${error}`}</Notice></Screen>;
  if (!data?.target) return <Screen>{null}</Screen>;
  return <RecipeFill data={data} target={data.target} start={start} today={today} />;
}

function RecipeFill({ data, target, start, today }: { data: PlanningData; target: DailyTarget; start: LocalDate; today: LocalDate }) {
  const { db, usda, write } = useData();
  const { isBusy, error, run } = useAction();
  const [needsKey, setNeedsKey] = useState(false);
  const [progress, setProgress] = useState<{ read: number; found: number } | null>(null);
  const [result, setResult] = useState<FoundRecipes | null>(null);
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(new Set());
  const isClosed = useRef(false);
  useEffect(() => {
    isClosed.current = false;
    return () => {
      isClosed.current = true;
    };
  }, []);

  const { recipes, settings, lots, profile: { rules, checks } } = data;
  const { candidates, needs } = useMemo(() => {
    const usable = findCandidates({ recipes, rules, checks, lots, settings, start, today }).candidates;
    return { candidates: usable, needs: findNeeds(usable, settings, start) };
  }, [recipes, rules, checks, lots, settings, start, today]);

  const find = () => run(async () => {
    const key = await getRecipeSearchKey();
    setNeedsKey(key === null);
    if (key === null) return;
    setProgress({ read: 0, found: 0 });
    try {
      const found = await findNewRecipes({ needs, candidates, recipes, rules, checks, lots, settings, start, today, target }, {
        search: (parameters) => searchRecipes(key, parameters), fetchPage: fetchRecipe,
        matchIngredients: (lines) => matchIngredients({ db, usda }, lines),
        createId: randomUUID, onProgress: setProgress, isCancelled: () => isClosed.current,
      });
      setResult(found);
      setChosenIds(new Set(found.recipes.filter(({ openChecks }) => openChecks.length === 0).map(({ recipe }) => recipe.id)));
    } finally {
      setProgress(null);
    }
  });

  const chosen = result?.recipes.filter(({ recipe }) => chosenIds.has(recipe.id)) ?? [];
  const add = () => run(async () => {
    await write(async (database) => {
      for (const { recipe } of chosen) await saveRecipe(database, recipe);
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  });
  const toggle = (id: string) => setChosenIds((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const findLabel = !progress ? 'Find recipes for me' : progress.read === 0 ? 'Searching…' : `Reading recipes… ${progress.found} found`;
  return (
    <Screen>
      {result ? null : (
        <Card>
          <Text>{describeNeeds(needs) ?? 'You have enough recipes for this plan.'}</Text>
          <Text variant="caption" color="textMuted">
            Recipes are found with Tiny Plates and read from their own pages. They must fit your allergy and diet rules and your
            longest cooking time. You choose which ones to keep.
          </Text>
          <Button label={findLabel} disabled={isBusy || needs.every(({ missing }) => missing === 0)} onPress={find} />
        </Card>
      )}
      {needsKey ? (
        <Card>
          <Text>Recipe search needs a free Tiny Plates key.</Text>
          <Button label="Open Settings" variant="secondary" onPress={() => router.push('/settings')} />
        </Card>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {result?.searchError ? <Notice>{result.searchError}</Notice> : null}
      {result ? <FoundList found={result.recipes} chosenIds={chosenIds} isBusy={isBusy} onToggle={toggle} /> : null}
      {chosen.length > 0 ? (
        <Button label={`Add ${chosen.length} ${chosen.length === 1 ? 'recipe' : 'recipes'}`} disabled={isBusy} onPress={add} />
      ) : null}
    </Screen>
  );
}

/** The quickest to check are shown first. */
const MAX_UNCHECKED_SHOWN = 8;
const GROUPS = Object.keys(GROUP_LABELS) as MealGroup[];

function FoundList({ found, chosenIds, isBusy, onToggle }: {
  found: readonly FoundRecipe[];
  chosenIds: ReadonlySet<string>;
  isBusy: boolean;
  onToggle: (id: string) => void;
}) {
  if (found.length === 0) return <Card><Text>No new recipes that fit were found. Try a longer cooking time, or add recipes from a link.</Text></Card>;
  const row = ({ recipe, openChecks }: FoundRecipe) => {
    const nutrients = chosenNutrition(recipe);
    return (
      <CheckRow key={recipe.id} title={recipe.title} isChecked={chosenIds.has(recipe.id)} disabled={isBusy}
        value={nutrients ? formatAmount(nutrients.kcal, ' kcal') : undefined}
        detail={[
          recipe.author, recipe.totalMinutes === null ? null : `${recipe.totalMinutes} min`,
          nutrients ? `${formatAmount(nutrients.protein, ' g')} protein` : null,
          openChecks.length > 0 ? `${openChecks.length} to check` : null,
        ].filter(Boolean).join(' · ')}
        onCheck={() => onToggle(recipe.id)} onPress={() => { if (recipe.sourceUrl) void Linking.openURL(recipe.sourceUrl); }} />
    );
  };
  const unchecked = found.filter(({ openChecks }) => openChecks.length > 0)
    .sort((a, b) => a.openChecks.length - b.openChecks.length).slice(0, MAX_UNCHECKED_SHOWN);
  return (
    <>
      <Text variant="caption" color="textMuted">Tap a name to see the recipe on its own site.</Text>
      {GROUPS.map((group) => {
        const fitting = found.filter((option) => option.group === group && option.openChecks.length === 0);
        return fitting.length > 0 ? <Card key={group}><Text variant="heading">{GROUP_LABELS[group]}</Text>{fitting.map(row)}</Card> : null;
      })}
      {unchecked.length > 0 ? (
        <Card>
          <Text variant="heading">Need an allergy or diet check</Text>
          <Text variant="caption" color="textMuted">These are not planned until you add them and check them on the recipe’s page.</Text>
          {unchecked.map(row)}
        </Card>
      ) : null}
    </>
  );
}
