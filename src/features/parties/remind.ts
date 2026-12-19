import { Alert, Linking } from 'react-native';
import { t } from '@mm/core/i18n';
import { formatINR, type Paise } from '@mm/core/lib/money';
import { whatsappNumber } from '@mm/core/features/parties/logic';

export function reminderText(name: string, balance: Paise, business: string): string {
  const key = balance >= 0 ? 'parties.remindMessage' : 'parties.remindMessageGive';
  return t(key, { name, business, amount: formatINR(Math.abs(balance)) });
}

/** Opens WhatsApp with a prefilled reminder. The user sends it themselves. */
export async function remindOnWhatsApp(phone: string | null, message: string): Promise<void> {
  const num = whatsappNumber(phone);
  if (!num) { Alert.alert(t('parties.noPhone')); return; }
  const text = encodeURIComponent(message);
  try {
    await Linking.openURL(`whatsapp://send?phone=${num}&text=${text}`);
  } catch {
    await Linking.openURL(`https://wa.me/${num}?text=${text}`);
  }
}

export async function remindBySms(phone: string | null, message: string): Promise<void> {
  if (!phone) { Alert.alert(t('parties.noPhone')); return; }
  await Linking.openURL(`sms:${phone.replace(/\s/g, '')}?body=${encodeURIComponent(message)}`);
}

export async function callPhone(phone: string | null): Promise<void> {
  if (!phone) { Alert.alert(t('parties.noPhone')); return; }
  await Linking.openURL(`tel:${phone.replace(/\s/g, '')}`);
}
