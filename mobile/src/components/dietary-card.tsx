import { useCallback } from 'react';
import { View } from 'react-native';

import { addDietaryChecks, loadDietaryProfile } from '@/db/dietary';
import { checkRecipe, describeFinding, formatTraits, hasRules, openChecks, type OpenCheck } from '@/domain/dietary';
import type { Recipe } from '@/domain/recipe-nutrition';
import { useData, useQuery } from '@/providers/data-provider';
import { spacing } from '@/theme';
import { Button, Card, Notice, Text } from './ui';
import { useAction } from './use-action';

/** Shows whether a recipe fits your allergies and diet, and why. */
export function DietaryCard({ recipe, isQuietWhenFits = false }: { recipe: Recipe; isQuietWhenFits?: boolean }) {
  const { data: profile, error } = useQuery(useCallback(({ db }) => loadDietaryProfile(db), []));
  if (error) return <Notice>{`Couldn’t check this recipe against your allergies and diet: ${error}`}</Notice>;
  if (!profile || !hasRules(profile.rules)) return null;

  const fit = checkRecipe(recipe, profile.rules, profile.checks);
  if (fit.status === 'fits' && isQuietWhenFits) return null;
  return (
    <Card>
      <Text variant="heading">Allergies and diet</Text>
      {fit.status === 'fits' ? <Text>Nothing you avoid was found.</Text> : null}
      {fit.status === 'blocked' ? (
        <>
          <Notice>This recipe has something you avoid, so it is left out of automatic plans.</Notice>
          {fit.findings.filter((finding) => finding.kind === 'contains').map((finding, i) => (
            <Reason key={i} text={finding.text} reason={describeFinding(finding)} />
          ))}
        </>
      ) : null}
      {fit.status === 'uncertain' ? (
        <>
          <Notice>Check these before you cook it. Until then, it is left out of automatic plans.</Notice>
          {openChecks(fit).map((check) => <CheckItem key={check.key} check={check} />)}
        </>
      ) : null}
      <Text variant="caption" color="textMuted">This reads the recipe’s words only. For an allergy, always read the labels too.</Text>
    </Card>
  );
}

function Reason({ text, reason }: { text: string; reason: string }) {
  return (
    <View>
      <Text>{text}</Text>
      <Text variant="caption" color="textMuted">{reason}</Text>
    </View>
  );
}

function CheckItem({ check: { key, text, reasons, traits } }: { check: OpenCheck }) {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  return (
    <View style={{ gap: spacing.sm }}>
      <Reason text={text} reason={reasons.join('. ')} />
      {error ? <Notice>{error}</Notice> : null}
      <Button label={`Mine has no ${formatTraits(traits, 'or')}`} variant="secondary" disabled={isBusy}
        onPress={() => run(() => write((db) => addDietaryChecks(db, traits.map((trait) => ({ key, trait })))))} />
    </View>
  );
}
