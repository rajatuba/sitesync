import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTranslation } from '@/i18n';
import { useNetworkStore } from '@/network/networkStore';
import type { NetworkMode } from '@/network/simulator';
import { Button } from '@/ui/components/Button';
import { Icon } from '@/ui/components/Icon';
import { RemoteEditPicker } from '@/ui/components/RemoteEditPicker';
import { SegmentedControl } from '@/ui/components/SegmentedControl';
import { SheetBody } from '@/ui/components/SheetBody';
import { SheetGrabber } from '@/ui/components/SheetGrabber';
import { SyncNowPanel } from '@/ui/components/SyncNowPanel';
import { resetAllData, useResetStore } from '@/ui/resetStore';
import { useTheme, type ThemeTokens } from '@/ui/theme';

const MODES: readonly NetworkMode[] = ['online', 'offline', 'flaky'];

/** The reviewer's controls: how the simulated network behaves, and debug actions (PRD §4.5). */
export default function NetworkScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useSafeAreaInsets();
  const resetting = useResetStore((s) => s.resetting);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const remoteEditY = useRef(0);

  return (
    <SheetBody>
      <SheetGrabber />
      <Text accessibilityRole="header" style={styles.title}>
        {t('network.title')}
      </Text>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + theme.spacing.xl }]}
      >
        <Section title={t('network.modeTitle')}>
          <ModePicker />
          <DeviceLine />
        </Section>
        <Section title={t('network.syncTitle')}>
          <SyncNowPanel />
        </Section>
        <View onLayout={(e) => (remoteEditY.current = e.nativeEvent.layout.y)}>
          <Section title={t('network.remoteEdit.title')}>
            <RemoteEditPicker
              // Starts over: after a reset, its last result is no longer true.
              key={String(resetting)}
              disabled={resetting}
              onDone={() => scrollRef.current?.scrollTo({ y: remoteEditY.current })}
            />
          </Section>
        </View>
        <Section title={t('network.reset.title')}>
          <ResetButton />
        </Section>
      </ScrollView>
    </SheetBody>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Always shows the chosen mode, also while the device is offline and the app can't follow it. */
function ModePicker() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const mode = useNetworkStore((s) => s.mode);
  const [notSaved, setNotSaved] = useState(false);

  async function choose(next: NetworkMode): Promise<void> {
    setNotSaved(false);
    try {
      await useNetworkStore.getState().setMode(next);
    } catch (e) {
      console.error('Could not save the network mode', e);
      // Unless another mode was chosen meanwhile: then that choice counts.
      if (useNetworkStore.getState().mode === next) setNotSaved(true);
    }
  }

  return (
    <>
      <SegmentedControl
        label={t('network.modeTitle')}
        options={MODES.map((value) => {
          const label = t(`network.mode.${value}`);
          return { value, label, accessibilityLabel: `${label}. ${t(`network.modeHint.${value}`)}` };
        })}
        value={mode}
        onChange={(next) => void choose(next)}
      />
      <Text style={styles.hint}>{t(`network.modeHint.${mode}`)}</Text>
      {notSaved && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {t('network.modeNotSaved')}
        </Text>
      )}
    </>
  );
}

/** The real connection of the device, which no mode can override (PRD N4). */
function DeviceLine() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const deviceOnline = useNetworkStore((s) => s.deviceOnline);
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      style={[styles.device, !deviceOnline && styles.deviceOffline]}
    >
      <Icon
        name={deviceOnline ? 'online' : 'offline'}
        size={20}
        color={deviceOnline ? theme.colors.textMuted : theme.colors.onPrimary}
      />
      <Text style={[styles.deviceText, !deviceOnline && styles.deviceOfflineText]}>
        {t(deviceOnline ? 'network.deviceOnline' : 'network.deviceOffline')}
      </Text>
    </View>
  );
}

function ResetButton() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const resetting = useResetStore((s) => s.resetting);
  const [done, setDone] = useState(false);

  async function reset(): Promise<void> {
    setDone(false);
    if (await resetAllData()) setDone(true);
  }

  const confirm = () =>
    Alert.alert(t('network.reset.confirmTitle'), t('network.reset.confirmMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('network.reset.confirm'), style: 'destructive', onPress: () => void reset() },
    ]);

  return (
    <>
      {done && (
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {t('network.reset.done')}
        </Text>
      )}
      <Button
        variant="danger"
        label={t(resetting ? 'network.reset.busy' : 'network.reset.action')}
        disabled={resetting}
        onPress={confirm}
      />
    </>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    title: {
      ...font.heading,
      // SheetGrabber takes up this room on Android.
      paddingTop: process.env.EXPO_OS === 'android' ? 0 : spacing.lg,
      paddingBottom: spacing.sm,
      paddingHorizontal: spacing.lg,
      color: colors.text,
    },
    scroll: { flex: 1 },
    content: { gap: spacing.xl, paddingTop: spacing.xs, paddingHorizontal: spacing.lg },
    section: { gap: spacing.sm },
    sectionTitle: { ...font.label, color: colors.textMuted },
    hint: { ...font.secondary, color: colors.text },
    error: { ...font.secondary, color: colors.danger },
    device: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    deviceOffline: {
      padding: spacing.md,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.primary,
    },
    deviceText: { ...font.secondary, flexShrink: 1, color: colors.textMuted },
    deviceOfflineText: { color: colors.onPrimary },
  });
