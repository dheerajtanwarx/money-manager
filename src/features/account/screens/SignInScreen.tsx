import React, { useLayoutEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { BigButton, Card, Field, Txt, Screen } from '../../../components';
import { useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import type { RootScreenProps } from '../../../app/types';
import { accountConfigured, PASSWORD_MIN, signIn, signUp } from '../api';
import { accountErrorMessage } from '../errors';

/** Sign in or create an account (one screen, two modes). */
export function SignInScreen({ navigation, route }: RootScreenProps<'SignIn'>) {
  const { c } = useTheme();
  const [mode, setMode] = useState<'signIn' | 'signUp'>(route.params?.mode ?? 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isUp = mode === 'signUp';

  useLayoutEffect(() => { navigation.setOptions({ title: isUp ? t('account.signUp') : t('account.signIn') }); }, [navigation, isUp]);

  const submit = async () => {
    if (isUp && password !== confirm) { setError(t('account.mismatch')); return; }
    setBusy(true);
    setError('');
    try {
      await (isUp ? signUp(email.trim(), password) : signIn(email.trim(), password));
      // The account screen connects this phone's books to the account (upload, download or ask).
      navigation.replace('Account', { link: true });
    } catch (e) {
      setError(accountErrorMessage(e));
      setBusy(false);
    }
  };

  if (!accountConfigured()) {
    return <Screen><Txt variant="muted">{t('account.notConfigured')}</Txt></Screen>;
  }

  return (
    <Screen>
      <Txt variant="muted">{t('account.signInHint')}</Txt>
      <Card style={{ gap: 14 }}>
        <Field label={t('account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
        <Field label={isUp ? t('account.passwordNew', { n: PASSWORD_MIN }) : t('account.password')} value={password} onChangeText={setPassword}
          secureTextEntry autoCapitalize="none" autoComplete={isUp ? 'new-password' : 'current-password'} maxLength={128} />
        {isUp ? (
          <Field label={t('account.passwordRepeat')} value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoComplete="new-password" maxLength={128} />
        ) : null}
        {error ? <Txt color={c.red} accessibilityLiveRegion="polite">{error}</Txt> : null}
        <BigButton label={isUp ? t('account.signUp') : t('account.signIn')} onPress={() => void submit()}
          disabled={busy || !email.trim() || !password || (isUp && password.length < PASSWORD_MIN)} />
      </Card>
      <Pressable accessibilityRole="button" onPress={() => { setMode(isUp ? 'signIn' : 'signUp'); setError(''); }} style={{ paddingVertical: 8 }}>
        <Txt color={c.primary} style={{ fontWeight: '600' }}>{isUp ? t('account.haveAccount') : t('account.noAccount')}</Txt>
      </Pressable>
      {!isUp ? (
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('ForgotPassword', { email: email.trim() })} style={{ paddingVertical: 8 }}>
          <Txt color={c.primary} style={{ fontWeight: '600' }}>{t('account.forgot')}</Txt>
        </Pressable>
      ) : null}
    </Screen>
  );
}
