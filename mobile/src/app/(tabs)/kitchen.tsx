import { router } from 'expo-router';

import { ChangeRow, LOCATION_LABELS } from '@/components/pantry';
import { Button, Card, ListRow, Notice, Row, Screen, Text } from '@/components/ui';
import { listChanges, listStock, type Lot } from '@/db/pantry';
import { toLocalDate } from '@/domain/dates';
import { formatExpiry, isUseSoon } from '@/domain/expiry';
import { LOCATIONS } from '@/domain/shelf-life';
import { formatStock } from '@/domain/stock';
import { useQuery } from '@/providers/data-provider';
import type { Databases } from '@/providers/open-databases';

const loadKitchen = async ({ db }: Databases) => {
  const [lastChange] = await listChanges(db, 1);
  return { lots: await listStock(db), lastChange };
};

function LotList({ title, lots, today, showsLocation = false }: {
  title: string;
  lots: readonly Lot[];
  today: string;
  showsLocation?: boolean;
}) {
  if (lots.length === 0) return null;
  return (
    <Card>
      <Text variant="heading">{title}</Text>
      {lots.map((lot) => (
        <ListRow key={lot.id} title={lot.name} value={formatStock(lot.stock, lot.unit)}
          detail={[formatExpiry(lot.expiresOn, today), showsLocation ? LOCATION_LABELS[lot.location] : null].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/pantry-item', params: { id: lot.id } })} />
      ))}
    </Card>
  );
}

export default function KitchenScreen() {
  const { data, error } = useQuery(loadKitchen);
  const today = toLocalDate(new Date());
  const soon = data?.lots.filter((lot) => isUseSoon(lot.expiresOn, today)) ?? [];
  const later = data?.lots.filter((lot) => !isUseSoon(lot.expiresOn, today)) ?? [];

  return (
    <Screen>
      <Text variant="title">Kitchen</Text>
      <Row>
        <Button label="Add item" grow onPress={() => router.push('/pantry-add')} />
        <Button label="Scan" accessibilityLabel="Scan barcode" variant="secondary" grow
          onPress={() => router.push({ pathname: '/scan', params: { target: 'pantry' } })} />
      </Row>
      {error ? <Notice>{`Couldn’t load your pantry: ${error}`}</Notice> : null}
      {data?.lots.length === 0 ? (
        <Card><Text color="textMuted">Food you have at home will appear here, with what to use first at the top.</Text></Card>
      ) : null}
      <LotList title="Use soon" lots={soon} today={today} showsLocation />
      {LOCATIONS.map((location) => (
        <LotList key={location} title={LOCATION_LABELS[location]} today={today}
          lots={later.filter((lot) => lot.location === location)} />
      ))}
      {data?.lastChange ? (
        <Card>
          <Text variant="heading">Last change</Text>
          <ChangeRow key={data.lastChange.id} change={data.lastChange} />
          <Button label="All changes" variant="plain" onPress={() => router.push('/pantry-history')} />
        </Card>
      ) : null}
    </Screen>
  );
}
