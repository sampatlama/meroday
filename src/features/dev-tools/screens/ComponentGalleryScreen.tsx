import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ShiftCard, WeekStrip } from '@/features/scheduling';
import type { Shift } from '@/features/scheduling';
import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  ListItem,
  LoadingState,
  Screen,
  Section,
  SegmentedControl,
  SkeletonCard,
  StatGrid,
  StatTile,
  TextField,
} from '@/shared/components';
import { colors, radius, spacing, typography, type TypographyVariant } from '@/shared/theme';
import { startOfWeek, todayKey, weekDays } from '@/shared/utils/datetime';

/**
 * DEVELOPMENT ONLY. Every design-system component in its main states, including long
 * German strings. Copy is intentionally not translated: this screen never ships.
 */
export function ComponentGalleryScreen() {
  const [segment, setSegment] = useState<'a' | 'b' | 'c'>('a');
  const [email, setEmail] = useState('');
  const [retrying, setRetrying] = useState(false);
  const today = todayKey();
  const days = weekDays(startOfWeek(today));
  const [selectedDay, setSelectedDay] = useState(today);
  // Gallery-only example data (development builds only).
  const sample = (over: Partial<Shift>): Shift => ({
    id: 'gallery',
    scheduleId: '',
    businessId: '',
    locationId: '',
    membershipId: 'm',
    positionId: null,
    startsAt: '2026-12-01T15:00:00Z',
    endsAt: '2026-12-01T23:00:00Z',
    notes: null,
    status: 'scheduled',
    breaks: [{ startsAt: '2026-12-01T19:00:00Z', endsAt: '2026-12-01T19:30:00Z', isPaid: false }],
    ...over,
  });

  const retry = () => {
    setRetrying(true);
    setTimeout(() => setRetrying(false), 1200);
  };

  return (
    <Screen edges={['bottom']} testID="screen-dev-components">
      <Section title="Colors">
        <View style={styles.swatches}>
          {(Object.keys(colors) as (keyof typeof colors)[])
            .filter((k) => !colors[k].startsWith('rgba'))
            .map((key) => (
              <View key={key} style={styles.swatch}>
                <View style={[styles.swatchColor, { backgroundColor: colors[key] }]} />
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {key}
                </AppText>
              </View>
            ))}
        </View>
      </Section>

      <Section title="Typography">
        {(Object.keys(typography) as TypographyVariant[]).map((v) => (
          <AppText key={v} variant={v}>
            {v} · Dienstplanveröffentlichung
          </AppText>
        ))}
      </Section>

      <Section title="Buttons">
        <View style={styles.wrap}>
          <Button label="Primary" />
          <Button label="Secondary" variant="secondary" />
          <Button label="Ghost" variant="ghost" />
          <Button label="Danger" variant="danger" />
        </View>
        <View style={styles.wrap}>
          <Button label="Small" size="sm" />
          <Button label="With icon" icon="add" />
          <Button label="Loading" loading />
          <Button label="Disabled" disabled />
        </View>
        <Button label="Large full width" size="lg" fullWidth />
        <Button
          label="Wochendienstplan für alle Mitarbeiter:innen veröffentlichen"
          icon="send-outline"
          fullWidth
        />
        <View style={styles.wrap}>
          <IconButton icon="chevron-back" accessibilityLabel="Back" />
          <IconButton icon="ellipsis-horizontal" accessibilityLabel="More" variant="tonal" />
        </View>
      </Section>

      <Section title="Inputs">
        <TextField
          label="E-Mail-Adresse"
          placeholder="name@betrieb.at"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          helperText="Wir senden die Einladung an diese Adresse."
        />
        <TextField label="With icon" leftIcon="search-outline" placeholder="Search" />
        <TextField label="Password" secureTextEntry placeholder="••••••••" />
        <TextField
          label="Error"
          value="anna@"
          errorText="Bitte gib eine gültige E-Mail-Adresse ein."
        />
        <TextField label="Disabled" value="Read only" disabled />
        <SegmentedControl
          accessibilityLabel="Segmented"
          value={segment}
          onChange={setSegment}
          options={[
            { value: 'a', label: 'Woche' },
            { value: 'b', label: 'Monat' },
            { value: 'c', label: 'Liste' },
          ]}
        />
      </Section>

      <Section title="Cards & lists">
        <Card>
          <AppText variant="subheading">Elevated card</AppText>
          <AppText tone="secondary">Default container for grouped content.</AppText>
        </Card>
        <Card variant="outlined">
          <AppText variant="subheading">Outlined card</AppText>
        </Card>
        <Card variant="tonal" onPress={() => undefined} accessibilityLabel="Pressable tonal card">
          <AppText variant="subheading" tone="accent">
            Tonal, pressable card
          </AppText>
        </Card>
        <Card padding="lg" style={{ paddingVertical: spacing.xs }}>
          <ListItem
            title="Maximilian Oberhauser-Kleinschmidt"
            subtitle="Service · Innere Stadt"
            leading={<Avatar name="Maximilian Oberhauser-Kleinschmidt" />}
            onPress={() => undefined}
            divider
          />
          <ListItem title="Disabled row" subtitle="Coming soon" disabled />
        </Card>
        <View style={styles.wrap}>
          <Badge label="Neutral" />
          <Badge label="Accent" tone="accent" />
          <Badge label="Veröffentlicht" tone="success" />
          <Badge label="Entwurf" tone="warning" />
          <Badge label="Error" tone="danger" />
        </View>
        <StatGrid>
          <StatTile icon="time-outline" label="Geplante Stunden" value="38:30" />
          <StatTile
            icon="create-outline"
            label="Unveröffentlichte Schichten"
            value="3"
            tone="warning"
          />
        </StatGrid>
      </Section>

      <Section title="Schedule">
        <WeekStrip
          days={days}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          markedDays={new Set(days.slice(0, 5))}
        />
        <ShiftCard
          shift={sample({})}
          employeeName="Sophie Mayr"
          positionName="Bar"
          locationName="Innere Stadt"
        />
        <ShiftCard
          shift={sample({ id: 'open', membershipId: null })}
          positionName="Service"
          locationName="Neubau"
        />
        <ShiftCard
          shift={sample({ id: 'cancelled', status: 'cancelled' })}
          employeeName="Elif Yılmaz"
        />
      </Section>

      <Section title="Loading">
        <Card>
          <LoadingState />
        </Card>
        <SkeletonCard />
      </Section>

      <Section title="Empty">
        <Card>
          <EmptyState
            title="Noch keine Schichten"
            message="Sobald Schichten geplant sind, erscheinen sie hier."
            action={{ label: 'Action', onPress: () => undefined }}
          />
        </Card>
      </Section>

      <Section title="Error">
        <Card>
          <ErrorState onRetry={retry} retrying={retrying} />
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  swatch: {
    width: 96,
    gap: spacing.xs,
  },
  swatchColor: {
    height: 40,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
});
