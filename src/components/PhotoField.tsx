import React from 'react';
import { Image, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Txt } from './Txt';
import { BigButton } from './BigButton';
import { radius, spacing, useTheme } from '../theme';
import { t } from '../i18n';
import { newId } from '../lib/id';

/** Copy a picked image into the app's own folder so it survives cache clean-up and is included in backups later. */
function persist(uri: string): string {
  const dir = new Directory(Paths.document, 'attachments');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const ext = uri.split('.').pop()?.split('?')[0] ?? 'jpg';
  const dest = new File(dir, `${newId()}.${ext}`);
  new File(uri).copy(dest);
  return dest.uri;
}

export function PhotoField({ value, onChange, label }: { value: string | null; onChange: (uri: string | null) => void; label?: string }) {
  const { c } = useTheme();

  const pick = async (camera: boolean) => {
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5 };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? undefined : res.assets[0];
    if (asset) onChange(persist(asset.uri));
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="label">{label ?? t('form.billPhoto')}</Txt>
      {value ? (
        <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
          <Image source={{ uri: value }} style={{ width: 96, height: 96, borderRadius: radius.md, backgroundColor: c.surfaceAlt }} />
          <Pressable onPress={() => onChange(null)} accessibilityRole="button" style={{ padding: spacing.md }}>
            <Txt bold color={c.red}>{t('form.removePhoto')}</Txt>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <BigButton kind="outline" label={t('form.camera')} onPress={() => void pick(true)} style={{ flex: 1 }} />
          <BigButton kind="outline" label={t('form.gallery')} onPress={() => void pick(false)} style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
}
