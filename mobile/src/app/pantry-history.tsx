import { useCallback } from 'react';

import { ChangeRow } from '@/components/pantry';
import { Card, Notice, Screen, Text } from '@/components/ui';
import { listChanges } from '@/db/pantry';
import { useQuery } from '@/providers/data-provider';

const SHOWN_CHANGES = 100;

export default function PantryHistoryScreen() {
  const { data: changes, error } = useQuery(useCallback(({ db }) => listChanges(db, SHOWN_CHANGES), []));
  return (
    <Screen>
      {error ? <Notice>{`Couldn’t load the changes: ${error}`}</Notice> : null}
      {changes ? (
        <Card>
          {/* The count in the key clears a refused undo's message once another change is undone. */}
          {changes.map((change) => <ChangeRow key={`${change.id}/${changes.length}`} change={change} />)}
          {changes.length === 0 ? <Text color="textMuted">No changes yet.</Text> : null}
        </Card>
      ) : null}
    </Screen>
  );
}
