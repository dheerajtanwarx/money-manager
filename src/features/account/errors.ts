import { t } from '@mm/core/i18n';
import { ApiError, PASSWORD_MIN } from './api';

/** A short, translated message for any account error. */
export function accountErrorMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return t('account.errors.generic');
  switch (e.code) {
    case 'not_configured': return t('account.notConfigured');
    case 'network': return t('account.errors.network');
    case 'invalid_credentials': return t('account.errors.invalidCredentials');
    case 'email_taken': return t('account.errors.emailTaken');
    case 'weak_password': return t('account.errors.weakPassword');
    case 'invalid_request': return t('account.errors.invalidRequest', { n: PASSWORD_MIN });
    case 'wrong_password': return t('account.errors.wrongPassword');
    case 'rate_limited': return t('account.errors.rateLimited', { min: Math.ceil((e.retryAfter ?? 60) / 60) });
    case 'unauthorized': case 'session_expired': return t('account.errors.sessionExpired');
    default: return t('account.errors.generic');
  }
}
