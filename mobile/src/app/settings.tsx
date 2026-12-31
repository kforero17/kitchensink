import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { Button, Card, Field, Notice, Screen, Text } from '@/components/ui';
import { useAction } from '@/components/use-action';
import { useData, useQuery } from '@/providers/data-provider';
import { exportBackup, pickAndRestoreBackup } from '@/services/backup-files';
import { getServerConfig, saveServerConfig, type ServerConfig } from '@/services/server';
import { getRecipeSearchKey, saveRecipeSearchKey } from '@/services/recipe-search';
import { disableHealth, enableHealth, isHealthAvailable, isHealthEnabled } from '@/services/health';

export default function SettingsScreen() {
  const { data, error } = useQuery(useCallback(async ({ db }) => ({
    isHealthOn: await isHealthEnabled(db), server: await getServerConfig(), recipeKey: await getRecipeSearchKey(),
  }), []));
  return (
    <Screen>
      {error ? <Notice>{`Couldn’t load settings: ${error}`}</Notice> : null}
      <Card>
        <Text variant="heading">Daily targets</Text>
        <Button label="Edit targets" variant="secondary" onPress={() => router.push('/targets')} />
      </Card>
      <Card>
        <Text variant="heading">Allergies and diet</Text>
        <Text color="textMuted">Marks recipes that contain something you avoid.</Text>
        <Button label="Edit allergies and diet" variant="secondary" onPress={() => router.push('/dietary')} />
      </Card>
      {data ? <HealthCard isOn={data.isHealthOn} /> : null}
      <BackupCard />
      {data ? <RecipeSearchCard saved={data.recipeKey} /> : null}
      {data ? <ServerCard saved={data.server} /> : null}
      <Text variant="caption" color="textMuted">
        Food data: USDA FoodData Central, and Open Food Facts under the Open Database License.
      </Text>
    </Screen>
  );
}

function HealthCard({ isOn }: { isOn: boolean }) {
  const { write, healthError } = useData();
  const { isBusy, error, run } = useAction();
  if (!isHealthAvailable()) return null;
  return (
    <Card>
      <Text variant="heading">Apple Health</Text>
      <Text color="textMuted">
        {isOn ? 'On. Kitchen reads your weight and saves what you log.' : 'Read your weight, and save calories and macros.'}
      </Text>
      {error ?? healthError ? <Notice>{error ?? healthError ?? ''}</Notice> : null}
      <Button label={isOn ? 'Turn off' : 'Turn on'} variant="secondary" disabled={isBusy}
        onPress={() => run(() => write(isOn ? disableHealth : enableHealth))} />
    </Card>
  );
}

function BackupCard() {
  const { write } = useData();
  const { isBusy, error, run } = useAction();
  const [message, setMessage] = useState<string | null>(null);

  const restore = () => run(async () => {
    setMessage(null);
    const restoredDates = await write(pickAndRestoreBackup, { getDiaryDates: (dates) => dates ?? [] });
    if (restoredDates) setMessage('Backup restored.');
  });
  const confirmRestore = () => Alert.alert(
    'Replace everything?',
    'Restoring replaces your foods, recipes, diary, targets and weights with the ones in the file.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Choose file', style: 'destructive', onPress: restore }],
  );

  return (
    <Card>
      <Text variant="heading">Backup</Text>
      <Text color="textMuted">Your data is only on this phone. Export a copy to keep somewhere safe.</Text>
      {error ? <Notice>{error}</Notice> : null}
      {message ? <Text accessibilityRole="alert">{message}</Text> : null}
      <Button label="Export backup" variant="secondary" disabled={isBusy} onPress={() => run(() => write(exportBackup))} />
      <Button label="Restore from file" variant="danger" disabled={isBusy} onPress={confirmRestore} />
    </Card>
  );
}

function RecipeSearchCard({ saved }: { saved: string | null }) {
  const { isBusy, error, run } = useAction();
  const [key, setKey] = useState(saved ?? '');
  const [isSaved, setIsSaved] = useState(false);
  const change = (text: string) => {
    setKey(text);
    setIsSaved(false);
  };
  return (
    <Card>
      <Text variant="heading">Recipe search (optional)</Text>
      <Text color="textMuted">
        Finds recipes with Tiny Plates. Make a free key at tinyplates.dev. It is kept on this phone and is not in backups.
      </Text>
      <Field label="Tiny Plates key" value={key} onChangeText={change} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      {error ? <Notice>{error}</Notice> : null}
      <Button label={isSaved ? 'Saved' : 'Save'} variant="secondary" disabled={isBusy} onPress={() => run(async () => {
        await saveRecipeSearchKey(key.trim());
        setIsSaved(true);
      })} />
    </Card>
  );
}

function ServerCard({ saved }: { saved: ServerConfig | null }) {
  const { isBusy, error, run } = useAction();
  const [url, setUrl] = useState(saved?.url ?? '');
  const [token, setToken] = useState(saved?.token ?? '');
  const [isSaved, setIsSaved] = useState(false);
  return (
    <Card>
      <Text variant="heading">Your server (optional)</Text>
      <Text color="textMuted">Lets Claude plan your week, and adds branded food search. Everything else works without it.</Text>
      <Field label="Address" value={url} onChangeText={setUrl} placeholder="https://" autoCapitalize="none"
        autoCorrect={false} keyboardType="url" />
      <Field label="Device token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" />
      {error ? <Notice>{error}</Notice> : null}
      <Button label={isSaved ? 'Saved' : 'Save'} variant="secondary" disabled={isBusy} onPress={() => run(async () => {
        setIsSaved(false);
        await saveServerConfig({ url: url.trim(), token: token.trim() });
        setIsSaved(true);
      })} />
    </Card>
  );
}
