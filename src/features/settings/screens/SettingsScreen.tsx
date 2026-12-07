import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Constants from 'expo-constants';
import { BigButton, Card, Chips, Field, Icon, SectionTitle, Sheet, SwitchRow, Txt, useToast } from '../../../components';
import { radius, spacing, touch, useTheme } from '../../../theme';
import { LANGUAGES, t, type Language } from '../../../i18n';
import { formatDate, formatDateTime, todayISO } from '../../../lib/date';
import type { RootScreenProps } from '../../../app/types';
import { settingNumber, useSettings } from '../store';
import { biometricAvailable, disableLock, lockEnabled } from '../lock';
import { backupAndShare, chooseAutoBackupFolder, pickBackup, restoreWithSafetyCopy, runAutoBackupIfDue } from '../backupFiles';
import { BackupError, backupCounts, formatRecoveryCode } from '../logic';
import { CloudError, cloudConfigured, fetchCloudBackup, onPendingChange, restoreFromCloud, runCloudSync, setCloudSync } from '../cloudSync';
import { clearDemo, seedDemo } from '../demo';
import { rescheduleAllReminders, rescheduleBackupReminders } from '../reminders';
import { syncAllTenants } from '../../rentals/repo';

const HOURS = [7, 8, 9, 10, 12, 18, 20, 21];

export function SettingsScreen({ navigation }: RootScreenProps<'Settings'>) {
  const { c } = useTheme();
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);
  const load = useSettings((s) => s.load);
  const toast = useToast((s) => s.show);
  const [busy, setBusy] = useState(false);
  const [lockOn, setLockOn] = useState(lockEnabled());
  const [codeOpen, setCodeOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [pending, setPending] = useState(0);

  useEffect(() => onPendingChange(setPending), []);

  useFocusEffect(useCallback(() => { setLockOn(lockEnabled()); }, []));

  const setNumber = async (key: string, v: number) => {
    await set(key, String(v));
    void rescheduleAllReminders().catch(() => undefined);
  };

  const toggleLock = (on: boolean) => {
    if (on) { navigation.navigate('SetPin'); return; }
    Alert.alert(t('settings.disableLockTitle'), t('settings.disableLockBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.turnOff'), style: 'destructive', onPress: async () => { await disableLock(); setLockOn(false); } },
    ]);
  };

  const toggleBio = async (on: boolean) => {
    if (on && !(await biometricAvailable())) { Alert.alert(t('settings.biometricMissing')); return; }
    await set('biometric', on ? '1' : '0');
  };

  const doBackup = async () => {
    setBusy(true);
    try {
      await backupAndShare();
      await set('lastBackupAt', new Date().toISOString());
      toast(t('settings.backupDone'));
    } catch { Alert.alert(t('settings.backupFailed')); } finally { setBusy(false); }
  };

  const doRestore = async () => {
    let b;
    try { b = await pickBackup(); } catch (e) {
      Alert.alert(e instanceof BackupError && e.reason === 'newer' ? t('settings.restoreNewer') : t('settings.restoreInvalid'));
      return;
    }
    if (!b) return;
    const n = backupCounts(b);
    Alert.alert(t('settings.restoreTitle'), t('settings.restoreBody', { date: formatDateTime(b.createdAt), ...n }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.restoreConfirm'), style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          await restoreWithSafetyCopy(b);
          await load();
          await syncAllTenants();
          void rescheduleAllReminders().catch(() => undefined);
          toast(t('settings.restoreDone'));
        } catch { Alert.alert(t('settings.restoreFailed')); } finally { setBusy(false); }
      } },
    ]);
  };

  const autoOn = values.autoBackup === '1';

  const toggleAuto = async (on: boolean) => {
    if (!on) { await set('autoBackup', '0'); return; }
    // A folder is needed first; without one the backup would vanish with the app.
    if (!values.autoBackupDir && !(await chooseAutoBackupFolder())) { Alert.alert(t('settings.autoFolderPickFailed')); return; }
    await set('autoBackup', '1');
    void runAutoBackupIfDue(true);
  };

  const autoNow = async () => {
    setBusy(true);
    try {
      const r = await runAutoBackupIfDue(true);
      if (r === 'done') toast(t('settings.autoDone', { folder: useSettings.getState().values.autoBackupDirName ?? '' }));
    } finally { setBusy(false); }
  };

  const cloudOn = values.cloudSync === '1';

  const toggleCloud = async (on: boolean) => {
    setBusy(true);
    try { await setCloudSync(on); } finally { setBusy(false); }
  };

  const cloudNow = async () => {
    setBusy(true);
    try {
      const r = await runCloudSync();
      if (r === 'done') toast(t('settings.cloudDone'));
      else if (r === 'skipped' && pending > 0) Alert.alert(t('settings.cloudOffline'));
      else if (r === 'skipped') toast(t('settings.cloudUpToDate'));
    } finally { setBusy(false); }
  };

  const shareCode = () => {
    const key = useSettings.getState().values.cloudSyncKey;
    if (key) void Share.share({ message: `${t('app.name')} — ${t('settings.cloudCode')}: ${formatRecoveryCode(key)}` });
  };

  const cloudRestore = async () => {
    let found;
    setBusy(true);
    try { found = await fetchCloudBackup(codeInput); } catch (e) {
      const msg = e instanceof BackupError ? (e.reason === 'newer' ? 'settings.restoreNewer' : 'settings.restoreInvalid')
        : e instanceof CloudError ? ({ badCode: 'settings.cloudBadCode', notFound: 'settings.cloudNotFound', offline: 'settings.cloudOffline',
          server: 'settings.cloudServer', notConfigured: 'settings.cloudNotConfigured' } as const)[e.reason] : 'settings.cloudServer';
      Alert.alert(t(msg));
      return;
    } finally { setBusy(false); }
    const { key, backup } = found;
    setRestoreOpen(false);
    Alert.alert(t('settings.restoreTitle'), t('settings.restoreBody', { date: formatDateTime(backup.createdAt), ...backupCounts(backup) }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.restoreConfirm'), style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          await restoreFromCloud(key, backup);
          await load();
          await syncAllTenants();
          void rescheduleAllReminders().catch(() => undefined);
          setCodeInput('');
          toast(t('settings.restoreDone'));
        } catch { Alert.alert(t('settings.restoreFailed')); } finally { setBusy(false); }
      } },
    ]);
  };

  const toggleDemo = (on: boolean) => {
    if (on) {
      void (async () => {
        setBusy(true);
        try { await seedDemo(todayISO()); await set('demoData', '1'); toast(t('settings.demoOn')); void rescheduleAllReminders().catch(() => undefined); } finally { setBusy(false); }
      })();
      return;
    }
    Alert.alert(t('settings.demoClearTitle'), t('settings.demoClearBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.remove'), style: 'destructive', onPress: async () => {
        setBusy(true);
        try { await clearDemo(); await set('demoData', '0'); toast(t('settings.demoCleared')); void rescheduleAllReminders().catch(() => undefined); } finally { setBusy(false); }
      } },
    ]);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xxl }}>
      <Section title={t('settings.language')}>
        <Chips value={(values.language === 'hi' ? 'hi' : 'en') as Language} options={LANGUAGES}
          onChange={async (v) => { await set('language', v); void rescheduleAllReminders().catch(() => undefined); }} />
      </Section>

      <Section title={t('settings.business')}>
        <LinkRow icon="store" label={t('settings.profile')} sub={values.businessName} onPress={() => navigation.navigate('BusinessProfile')} />
        <LinkRow icon="shape" label={t('settings.categories')} onPress={() => navigation.navigate('Categories')} />
      </Section>

      <Section title={t('settings.appearance')}>
        <Txt style={{ fontWeight: '500' }}>{t('settings.theme')}</Txt>
        <Chips value={(values.theme ?? 'system') as 'system' | 'light' | 'dark'} onChange={(v) => void set('theme', v)}
          options={[{ value: 'system', label: t('settings.themeSystem') }, { value: 'light', label: t('settings.themeLight') }, { value: 'dark', label: t('settings.themeDark') }]} />
      </Section>

      <Section title={t('settings.reminders')}>
        <Txt style={{ fontWeight: '500' }}>{t('settings.reminderTime')}</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chips value={String(settingNumber(values, 'reminderHour'))} onChange={(v) => void setNumber('reminderHour', Number(v))}
            options={HOURS.map((h) => ({ value: String(h), label: hourLabel(h) }))} />
        </ScrollView>
        <Stepper label={t('settings.emiDaysBefore')} value={settingNumber(values, 'emiRemindDaysBefore')} min={0} max={10} onChange={(v) => void setNumber('emiRemindDaysBefore', v)} />
        <Stepper label={t('settings.rentGrace')} value={settingNumber(values, 'rentOverdueAfterDays')} min={0} max={15} onChange={(v) => void setNumber('rentOverdueAfterDays', v)} />
        <Stepper label={t('settings.dueSoon')} value={settingNumber(values, 'dueSoonDays')} min={1} max={30} onChange={(v) => void setNumber('dueSoonDays', v)} />
        <Txt variant="small">{t('settings.remindersHint')}</Txt>
      </Section>

      <Section title={t('settings.security')}>
        <SwitchRow label={t('settings.appLock')} hint={t('settings.appLockHint')} value={lockOn} onChange={toggleLock} />
        {lockOn ? (
          <>
            <SwitchRow label={t('settings.biometric')} hint={t('settings.biometricHint')} value={values.biometric !== '0'} onChange={(v) => void toggleBio(v)} />
            <LinkRow icon="form-textbox-password" label={t('settings.changePin')} onPress={() => navigation.navigate('SetPin')} />
          </>
        ) : null}
      </Section>

      <Section title={t('settings.backup')}>
        <Txt variant="muted">{values.lastBackupAt ? t('settings.lastBackup', { date: formatDate(values.lastBackupAt.slice(0, 10)) }) : t('settings.neverBackedUp')}</Txt>
        <LinkRow icon="cloud-upload" label={t('settings.backupNow')} sub={t('settings.backupHint')} onPress={() => void doBackup()} disabled={busy} />
        <LinkRow icon="backup-restore" label={t('settings.restore')} onPress={() => void doRestore()} disabled={busy} />
        <SwitchRow label={t('settings.backupPhotos')} hint={t('settings.backupPhotosHint')} value={values.backupPhotos !== '0'}
          onChange={(v) => void set('backupPhotos', v ? '1' : '0')} />
        <SwitchRow label={t('settings.weeklyBackup')} hint={t('settings.weeklyBackupHint')} value={values.backupReminderWeekly !== '0'}
          onChange={async (v) => { await set('backupReminderWeekly', v ? '1' : '0'); void rescheduleBackupReminders().catch(() => undefined); }} />
      </Section>

      <Section title={t('settings.autoBackup')}>
        <SwitchRow label={t('settings.autoBackup')} hint={t('settings.autoBackupHint')} value={autoOn} onChange={(v) => void toggleAuto(v)} />
        {autoOn ? (
          <>
            <Txt style={{ fontWeight: '500' }}>{t('settings.autoFreq')}</Txt>
            <Chips value={values.autoBackupFreq === 'weekly' ? 'weekly' : 'daily'} onChange={(v) => void set('autoBackupFreq', v)}
              options={[{ value: 'daily', label: t('settings.daily') }, { value: 'weekly', label: t('settings.weekly') }]} />
            <LinkRow icon="folder-outline" label={t('settings.autoFolder')}
              sub={values.autoBackupDirName ? `${values.autoBackupDirName} · ${t('settings.autoFolderChange')}` : t('settings.autoFolderNone')}
              onPress={() => void chooseAutoBackupFolder()} disabled={busy} />
            {values.autoBackupError === '1' ? (
              <Txt color={c.red} style={{ fontWeight: '500' }}>{t('settings.autoFailed')}</Txt>
            ) : (
              <Txt variant="muted">{values.lastAutoBackupAt ? t('settings.autoLast', { date: formatDateTime(values.lastAutoBackupAt) }) : t('settings.autoNever')}</Txt>
            )}
            <LinkRow icon="play-circle-outline" label={t('settings.autoNow')} onPress={() => void autoNow()} disabled={busy || !values.autoBackupDir} />
            <Txt variant="small">{t('settings.autoNote')}</Txt>
          </>
        ) : null}
      </Section>

      <Section title={t('settings.cloud')}>
        {cloudConfigured() ? (
          <>
            <SwitchRow label={t('settings.cloud')} hint={t('settings.cloudHint')} value={cloudOn} onChange={(v) => { if (!busy) void toggleCloud(v); }} />
            {cloudOn ? (
              <>
                {values.cloudSyncError === '1' ? (
                  <Txt color={c.red} style={{ fontWeight: '500' }}>{t('settings.cloudFailed')}</Txt>
                ) : null}
                <Txt variant="muted">
                  {pending > 0 ? t('settings.cloudPending', { n: pending }) : t('settings.cloudUpToDate')}
                  {values.lastCloudSyncAt ? ` · ${t('settings.cloudLast', { date: formatDateTime(values.lastCloudSyncAt) })}` : ''}
                </Txt>
                <LinkRow icon="cloud-sync" label={t('settings.cloudNow')} onPress={() => void cloudNow()} disabled={busy} />
                <LinkRow icon="key-variant" label={t('settings.cloudCode')} sub={t('settings.cloudCodeHint')} onPress={() => setCodeOpen(true)} />
              </>
            ) : null}
            <LinkRow icon="cloud-download" label={t('settings.cloudRestore')} onPress={() => setRestoreOpen(true)} disabled={busy} />
            <Txt variant="small">{t('settings.cloudPhotosNote')}</Txt>
          </>
        ) : (
          <Txt variant="muted">{t('settings.cloudNotConfigured')}</Txt>
        )}
      </Section>

      <Sheet visible={codeOpen} onClose={() => setCodeOpen(false)} title={t('settings.cloudCode')}>
        <Txt selectable style={{ fontSize: 17, fontWeight: '600', letterSpacing: 0.5 }}>{formatRecoveryCode(values.cloudSyncKey ?? '')}</Txt>
        <Txt color={c.red}>{t('settings.cloudCodeWarn')}</Txt>
        <BigButton label={t('settings.cloudCodeShare')} icon="share-variant" onPress={shareCode} />
      </Sheet>

      <Sheet visible={restoreOpen} onClose={() => setRestoreOpen(false)} title={t('settings.cloudRestore')}>
        <Field label={t('settings.cloudRestoreEnter')} value={codeInput} onChangeText={setCodeInput}
          autoCapitalize="none" autoCorrect={false} multiline placeholder="ab12cd34-…" />
        <BigButton label={t('settings.cloudFetch')} icon="cloud-search" onPress={() => void cloudRestore()} disabled={busy || !codeInput.trim()} />
      </Sheet>

      <Section title={t('settings.demo')}>
        <SwitchRow label={t('settings.demo')} hint={t('settings.demoHint')} value={values.demoData === '1'} onChange={toggleDemo} />
      </Section>

      <Section title={t('settings.about')}>
        <Txt>{t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</Txt>
        <Txt variant="muted">{t('settings.dataOnPhone')}</Txt>
      </Section>
    </ScrollView>
  );
}

function hourLabel(h: number): string {
  return t(h < 12 ? 'settings.hourAm' : h < 17 ? 'settings.hourPm' : 'settings.hourNight', { h: h % 12 === 0 ? 12 : h % 12 });
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle>{title}</SectionTitle>
      <Card style={{ gap: spacing.sm, paddingVertical: spacing.md }}>{children}</Card>
    </View>
  );
}

function LinkRow({ icon, label, sub, onPress, disabled }: { icon: React.ComponentProps<typeof Icon>['name']; label: string; sub?: string; onPress: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch, opacity: disabled ? 0.5 : 1, backgroundColor: pressed ? c.surfaceAlt : 'transparent', borderRadius: radius.sm })}>
      <Icon name={icon} color={c.primary} size={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontWeight: '500' }}>{label}</Txt>
        {sub ? <Txt variant="muted">{sub}</Txt> : null}
      </View>
      <Icon name="chevron-right" color={c.textMuted} size={22} />
    </Pressable>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      <StepBtn icon="minus" next={value - 1} a11y={`${label} −`} min={min} max={max} onChange={onChange} />
      <Txt style={{ minWidth: 32, textAlign: 'center', fontSize: 17, fontWeight: '600' }} accessibilityLiveRegion="polite">{value}</Txt>
      <StepBtn icon="plus" next={value + 1} a11y={`${label} +`} min={min} max={max} onChange={onChange} />
    </View>
  );
}

function StepBtn({ icon, next, a11y, min, max, onChange }: { icon: 'minus' | 'plus'; next: number; a11y: string; min: number; max: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const off = next < min || next > max;
  return (
    <Pressable onPress={() => onChange(next)} disabled={off} accessibilityRole="button" accessibilityLabel={a11y}
      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}>
      <Icon name={icon} color={c.text} />
    </Pressable>
  );
}
