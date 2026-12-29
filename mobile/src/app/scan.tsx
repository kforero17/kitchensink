import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, Notice, Screen, Text } from '@/components/ui';
import { findFoodByBarcode, saveFood } from '@/db/foods';
import { useData } from '@/providers/data-provider';
import { toMessage } from '@/services/errors';
import { lookUpBarcode, normalizeBarcode } from '@/services/open-food-facts';
import { spacing, useColors } from '@/theme';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];

type ScanState =
  | { status: 'scanning' }
  | { status: 'looking'; barcode: string }
  | { status: 'unknown'; barcode: string; name: string; brand: string }
  | { status: 'failed'; barcode: string; message: string };

export default function ScanScreen() {
  const colors = useColors();
  // Set when the scanned food should go to the pantry instead of the diary.
  const { target } = useLocalSearchParams<{ target?: 'pantry' }>();
  const { db, write } = useData();
  const [permission, requestPermission] = useCameraPermissions();
  const [state, setState] = useState<ScanState>({ status: 'scanning' });
  // The camera reports the same code many times before React re-renders.
  const isHandling = useRef(false);

  const openFood = (id: string) =>
    router.replace({ pathname: target === 'pantry' ? '/pantry-add' : '/food', params: { id } });

  const lookUp = async (barcode: string) => {
    setState({ status: 'looking', barcode });
    try {
      const saved = await findFoodByBarcode(db, barcode);
      if (saved) return openFood(saved.id);
      const result = await lookUpBarcode(barcode);
      if (result.status === 'found') {
        await write((database) => saveFood(database, result.food, barcode));
        return openFood(result.food.id);
      }
      const known = result.status === 'incomplete' ? result : { name: '', brand: '' };
      setState({ status: 'unknown', barcode, name: known.name, brand: known.brand });
    } catch (cause) {
      setState({ status: 'failed', barcode, message: toMessage(cause) });
    }
  };
  const scanAgain = () => {
    isHandling.current = false;
    setState({ status: 'scanning' });
  };

  if (!permission) return <Screen>{null}</Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <Text>Kitchen needs the camera to scan barcodes.</Text>
        {permission.canAskAgain
          ? <Button label="Continue" onPress={requestPermission} />
          : <Button label="Open Settings" onPress={() => Linking.openSettings()} />}
      </Screen>
    );
  }

  const createFood = (barcode: string, name = '', brand = '') =>
    router.replace({ pathname: '/custom-food', params: { barcode, name, brand, target } });

  return (
    <View style={styles.fill}>
      <CameraView
        style={styles.fill}
        accessibilityLabel="Barcode camera"
        barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
        onBarcodeScanned={state.status === 'scanning' ? ({ data }) => {
          if (isHandling.current) return;
          isHandling.current = true;
          void lookUp(normalizeBarcode(data));
        } : undefined}
      />
      <View style={[styles.panel, { backgroundColor: colors.background }]}>
        {state.status === 'scanning' ? <Text>Point the camera at a food barcode.</Text> : null}
        {state.status === 'looking' ? <Text accessibilityLiveRegion="polite">Looking up {state.barcode}…</Text> : null}
        {state.status === 'unknown' ? (
          <>
            <Text>{state.name ? `${state.name} has no complete nutrition data.` : `No product found for ${state.barcode}.`}</Text>
            <Text variant="caption" color="textMuted">Enter it from the label once and the next scan will find it.</Text>
            <Button label="Enter from label" onPress={() => createFood(state.barcode, state.name, state.brand)} />
            <Button label="Scan again" variant="secondary" onPress={scanAgain} />
          </>
        ) : null}
        {state.status === 'failed' ? (
          <>
            <Notice>{`Couldn’t look up this barcode: ${state.message}`}</Notice>
            <Button label="Try again" onPress={() => lookUp(state.barcode)} />
            <Button label="Enter from label" variant="secondary" onPress={() => createFood(state.barcode)} />
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.md },
});
