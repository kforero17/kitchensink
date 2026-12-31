import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, useColorScheme, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { DataProvider } from '@/providers/data-provider';
import { DiarySelectionProvider } from '@/providers/diary-selection-provider';
import { useColors } from '@/theme';

function DatabaseError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Screen>
      <Text variant="title">Couldn’t open your data</Text>
      <Text>Nothing has been deleted. Try again, or restart the app if this keeps happening.</Text>
      <Text variant="caption" color="textMuted">{message}</Text>
      <Button label="Try again" onPress={onRetry} />
    </Screen>
  );
}

function Loading() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator accessibilityLabel="Opening your diary" />
    </View>
  );
}

export default function RootLayout() {
  const colors = useColors();
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.background, text: colors.text },
  };
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <DataProvider
        loading={<Loading />}
        renderError={(message, retry) => <DatabaseError message={message} onRetry={retry} />}
      >
        <DiarySelectionProvider>
          <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="food" options={{ title: 'Add food' }} />
            <Stack.Screen name="custom-food" options={{ title: 'Food details' }} />
            <Stack.Screen name="quick-add" options={{ title: 'Quick add' }} />
            <Stack.Screen name="scan" options={{ title: 'Scan barcode' }} />
            <Stack.Screen name="entry" options={{ title: 'Edit entry' }} />
            <Stack.Screen name="recipe" options={{ title: 'Recipe' }} />
            <Stack.Screen name="recipe-search" options={{ title: 'Find recipes' }} />
            <Stack.Screen name="recipe-fill" options={{ title: 'Fill my recipes' }} />
            <Stack.Screen name="recipe-import" options={{ title: 'Add from link' }} />
            <Stack.Screen name="recipe-edit" options={{ title: 'Recipe' }} />
            <Stack.Screen name="recipe-ingredient" options={{ title: 'Ingredient' }} />
            <Stack.Screen name="plan-entry" options={{ title: 'Plan a meal' }} />
            <Stack.Screen name="plan-week" options={{ title: 'Plan my week' }} />
            <Stack.Screen name="cook" options={{ title: 'Cook' }} />
            <Stack.Screen name="grocery-item" options={{ title: 'Grocery item' }} />
            <Stack.Screen name="pantry-add" options={{ title: 'Add to pantry' }} />
            <Stack.Screen name="pantry-item" options={{ title: 'Pantry item' }} />
            <Stack.Screen name="pantry-history" options={{ title: 'Pantry changes' }} />
            <Stack.Screen name="targets" options={{ title: 'Daily targets' }} />
            <Stack.Screen name="dietary" options={{ title: 'Allergies and diet' }} />
            <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          </Stack>
        </DiarySelectionProvider>
      </DataProvider>
    </ThemeProvider>
  );
}
