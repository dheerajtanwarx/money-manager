import React, { useState } from 'react';
import { BigButton, Card, Field, Txt, Screen } from '../../../components';
import { useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import type { RootScreenProps } from '../../../app/types';
import { forgotPassword } from '../api';
import { accountErrorMessage } from '../errors';

/** Asks for a reset link. The link opens the web app, where the new password is chosen. */
export function ForgotPasswordScreen({ route }: RootScreenProps<'ForgotPassword'>) {
  const { c } = useTheme();
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError('');
    try { await forgotPassword(email.trim()); setSent(true); } catch (e) { setError(accountErrorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Txt variant="muted">{t('account.forgotHint')}</Txt>
      <Card style={{ gap: 14 }}>
        {sent ? (
          <Txt color={c.green}>{t('account.linkSent', { email: email.trim() })}</Txt>
        ) : (
          <>
            <Field label={t('account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
            {error ? <Txt color={c.red}>{error}</Txt> : null}
            <BigButton label={t('account.sendLink')} onPress={() => void submit()} disabled={busy || !email.trim()} />
          </>
        )}
      </Card>
    </Screen>
  );
}
