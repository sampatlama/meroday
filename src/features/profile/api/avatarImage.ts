import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import {
  AVATAR_PIXELS,
  base64ToBytes,
  centerSquareCrop,
  validateAvatarSource,
  type AvatarMimeType,
} from '../domain/avatar';

export interface PreparedAvatar {
  bytes: Uint8Array;
  mimeType: AvatarMimeType;
  /** Local URI of the processed square, for the preview before upload. */
  previewUri: string;
}

/**
 * Lets the user choose a photo and turns it into a 512×512 JPEG.
 *
 * iOS and Android show the system crop editor (square). Web has no crop editor, so the
 * largest centred square is used and shown as a preview before upload. Re-encoding strips
 * metadata such as GPS location and converts HEIC to JPEG.
 * Returns null when the user cancels. Throws `{ code: 'avatar_unsupportedType' | 'avatar_tooLarge' }`.
 */
export async function pickAvatarImage(): Promise<PreparedAvatar | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    allowsEditing: Platform.OS !== 'web',
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];

  const problem = validateAvatarSource(asset);
  if (problem) throw Object.assign(new Error(problem), { code: `avatar_${problem}` });

  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > 0 && asset.height > 0 && asset.width !== asset.height) {
    context.crop(centerSquareCrop(asset.width, asset.height));
  }
  context.resize({ width: AVATAR_PIXELS, height: AVATAR_PIXELS });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!saved.base64)
    throw Object.assign(new Error('unreadable'), { code: 'avatar_unsupportedType' });

  return { bytes: base64ToBytes(saved.base64), mimeType: 'image/jpeg', previewUri: saved.uri };
}
