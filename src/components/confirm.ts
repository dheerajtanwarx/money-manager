import { Alert } from 'react-native';
import { t } from '@mm/core/i18n';

/** Ask before destructive actions. Resolves true if the user confirmed. */
export function confirmDelete(title?: string, body?: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title ?? t('common.confirmDeleteTitle'), body ?? t('common.confirmDeleteBody'), [
      { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: t('common.delete'), style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
