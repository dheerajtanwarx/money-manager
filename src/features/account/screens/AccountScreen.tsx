import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BigButton, Card, Field, Group, ListItem, SectionTitle, Sheet, Txt, Screen, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { formatDateTime } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { changePassword, deleteAccount, listSessions, PASSWORD_MIN, refreshAccount, resendVerification, revokeSession, signOut, type DeviceSession } from '../api';
import { accountErrorMessage } from '../errors';
import { useAccount } from '../store';
import { syncLabel } from '../../sync/label';
import { startLinkFlow } from '../../sync/linkFlow';
import { refreshSyncState, runSync, stopSync, useSync } from '../../sync/service';

export function AccountScreen({ navigation, route }: RootScreenProps<'Account'>) {
  const { c } = useTheme();
  const account = useAccount((s) => s.account);
  const toast = useToast((s) => s.show);
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const sync = useSync();
  const [linking, setLinking] = useState(false);

  // Right after signing in: connect this phone's books to the account, once.
  const linkStarted = useRef(false);
  useEffect(() => {
    if (!route.params?.link || linkStarted.current || !account) return;
    linkStarted.current = true;
    void startLinkFlow(setLinking).then((on) => { if (on) toast(t('sync.on')); });
  }, [route.params?.link, account, toast]);

  // Online refresh each time the screen opens; offline, the cached account is shown.
  useFocusEffect(useCallback(() => {
    let alive = true;
    void (async () => {
      try {
        await refreshAccount();
        const list = await listSessions();
        if (alive) { setSessions(list); setError(''); }
      } catch (e) {
        if (alive) setError(accountErrorMessage(e));
      }
    })();
    return () => { alive = false; };
  }, []));

  if (!account) {
    return (
      <Screen>
        <Txt variant="muted">{t('account.signInHint')}</Txt>
        <BigButton label={t('account.signIn')} onPress={() => navigation.replace('SignIn', {})} />
      </Screen>
    );
  }

  const doResend = async () => {
    try { await resendVerification(); toast(t('account.resent')); } catch (e) { Alert.alert(accountErrorMessage(e)); }
  };

  const doRevoke = (s: DeviceSession) => {
    const name = s.deviceName ?? (s.platform === 'web' ? t('account.webBrowser') : t('account.androidPhone'));
    Alert.alert(t('account.signOutDeviceConfirm', { name }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('account.signOutDevice'), style: 'destructive', onPress: async () => {
        try { await revokeSession(s.id); setSessions((l) => l?.filter((x) => x.id !== s.id) ?? null); } catch (e) { Alert.alert(accountErrorMessage(e)); }
      } },
    ]);
  };

  const doSignOut = () => {
    const body = t('account.signOutConfirm', { email: account.email }) + (sync.pending ? `\n\n${t('sync.signOutPending', { n: sync.pending })}` : '');
    Alert.alert(t('account.signOut'), body, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('account.signOut'), style: 'destructive', onPress: async () => {
        setBusy(true);
        await signOut();
        await refreshSyncState().catch(() => undefined);
        setBusy(false);
        navigation.goBack();
      } },
    ]);
  };

  return (
    <Screen>
      <Card style={{ gap: spacing.sm }}>
        <Txt style={{ fontWeight: '600' }}>{t('account.signedInAs', { email: account.email })}</Txt>
        {account.emailVerified ? (
          <Txt color={c.green}>{t('account.verified')}</Txt>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <Txt color={c.orange}>{t('account.notVerified')}</Txt>
            <BigButton kind="outline" label={t('account.resend')} onPress={() => void doResend()} />
          </View>
        )}
      </Card>

      <SectionTitle>{t('sync.title')}</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <Txt color={sync.status === 'error' || sync.status === 'upgrade' ? c.red : undefined}>{linking ? t('sync.linking') : syncLabel(sync)}</Txt>
        {sync.status === 'off' ? (
          <BigButton label={t('sync.turnOn')} icon="cloud-sync" disabled={linking} onPress={() => void startLinkFlow(setLinking).then((on) => { if (on) toast(t('sync.on')); })} />
        ) : (
          <BigButton kind="outline" label={t('sync.now')} icon="sync" disabled={linking || sync.status === 'syncing'} onPress={() => void runSync()} />
        )}
        <Txt variant="small">{t('sync.photosNote')}</Txt>
      </Card>

      {error ? <Txt color={c.red}>{error}</Txt> : null}

      <SectionTitle>{t('account.devices')}</SectionTitle>
      {sessions ? (
        <Group>
          {sessions.map((s) => (
            <ListItem key={s.id} icon={s.platform === 'web' ? 'monitor' : 'cellphone'} chevron={false}
              title={`${s.deviceName ?? (s.platform === 'web' ? t('account.webBrowser') : t('account.androidPhone'))}${s.current ? ` · ${t('account.thisDevice')}` : ''}`}
              subtitle={t('account.lastActive', { date: formatDateTime(s.lastUsedAt) })}
              onPress={s.current ? undefined : () => doRevoke(s)}
              right={s.current ? undefined : <Txt color={c.red} style={{ fontWeight: '600' }}>{t('account.signOutDevice')}</Txt>} />
          ))}
        </Group>
      ) : <Txt variant="muted">…</Txt>}

      <SectionTitle>{t('account.security')}</SectionTitle>
      <Group>
        <ListItem icon="lock-reset" title={t('account.changePassword')} onPress={() => setPwOpen(true)} />
        <ListItem icon="logout" title={t('account.signOut')} onPress={doSignOut} disabled={busy} />
        <ListItem icon="account-remove" iconColor={c.red} title={t('account.deleteAccount')} subtitle={t('account.deleteHint')} onPress={() => setDelOpen(true)} />
      </Group>

      <ChangePasswordSheet visible={pwOpen} onClose={() => setPwOpen(false)} onDone={() => { setPwOpen(false); toast(t('account.passwordChanged')); }} />
      <DeleteSheet visible={delOpen} onClose={() => setDelOpen(false)} onDone={() => { setDelOpen(false); toast(t('account.deleted')); navigation.goBack(); }} />
    </Screen>
  );
}

function ChangePasswordSheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const { c } = useTheme();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError('');
    try { await changePassword(current, next); setCurrent(''); setNext(''); onDone(); } catch (e) { setError(accountErrorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('account.changePassword')}>
      <Field label={t('account.currentPassword')} value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      <Field label={t('account.newPassword', { n: PASSWORD_MIN })} value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" autoComplete="new-password" maxLength={128} />
      {error ? <Txt color={c.red}>{error}</Txt> : null}
      <BigButton label={t('common.save')} onPress={() => void submit()} disabled={busy || !current || next.length < PASSWORD_MIN} />
    </Sheet>
  );
}

function DeleteSheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const { c } = useTheme();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError('');
    try { await deleteAccount(password); await stopSync(); setPassword(''); onDone(); } catch (e) { setError(accountErrorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('account.deleteAccount')}>
      <Txt>{t('account.deleteHint')}</Txt>
      <Field label={t('account.deleteConfirm')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
      {error ? <Txt color={c.red}>{error}</Txt> : null}
      <BigButton kind="danger" label={t('account.deleteAccount')} onPress={() => void submit()} disabled={busy || !password} />
    </Sheet>
  );
}
