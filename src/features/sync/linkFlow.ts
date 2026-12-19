import { Alert } from 'react-native';
import { t } from '@mm/core/i18n';
import { accountErrorMessage } from '../account/errors';
import { linkSignedInAccount, replaceCloudData, downloadCloudData } from './service';

function ask(title: string, body: string, buttons: { text: string; style?: 'cancel' | 'destructive' | 'default'; value: string }[]): Promise<string> {
  return new Promise((resolve) => {
    Alert.alert(title, body, buttons.map((b) => ({ text: b.text, style: b.style, onPress: () => resolve(b.value) })),
      { cancelable: true, onDismiss: () => resolve('cancel') });
  });
}

/**
 * Connects this phone to the signed-in account. Upload or download happen without questions; when both the
 * phone and the account hold data the user chooses, because two sets of books are never merged.
 * Returns true if sync is on afterwards.
 */
export async function startLinkFlow(onBusy: (busy: boolean) => void): Promise<boolean> {
  onBusy(true);
  try {
    const plan = await linkSignedInAccount();
    if (plan !== 'choose') return true;
    onBusy(false);
    const choice = await ask(t('sync.chooseTitle'), t('sync.chooseBody'), [
      { text: t('common.cancel'), style: 'cancel', value: 'cancel' },
      { text: t('sync.replaceCloud'), style: 'destructive', value: 'replace' },
      { text: t('sync.useCloud'), value: 'cloud' },
    ]);
    if (choice === 'cloud') {
      onBusy(true);
      await downloadCloudData();
      return true;
    }
    if (choice === 'replace') {
      const sure = await ask(t('sync.replaceTitle'), t('sync.replaceBody'), [
        { text: t('common.cancel'), style: 'cancel', value: 'cancel' },
        { text: t('sync.replaceConfirm'), style: 'destructive', value: 'yes' },
      ]);
      if (sure !== 'yes') return false;
      onBusy(true);
      await replaceCloudData();
      return true;
    }
    return false;
  } catch (e) {
    Alert.alert(t('sync.linkFailed'), accountErrorMessage(e));
    return false;
  } finally {
    onBusy(false);
  }
}
