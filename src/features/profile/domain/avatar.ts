/**
 * Profile picture rules. The `avatars` bucket enforces type and size again on the server
 * (JPEG/PNG/WebP, 2 MB), and storage policies restrict writes to the user's own folder.
 */
export const AVATAR_BUCKET = 'avatars';
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
/** Pictures are stored as a square of this many pixels. */
export const AVATAR_PIXELS = 512;
/** Larger originals are rejected before processing to protect the device's memory. */
export const AVATAR_MAX_SOURCE_BYTES = 25 * 1024 * 1024;

export type AvatarMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
const EXTENSIONS: Record<AvatarMimeType, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Formats accepted from the picker. HEIC/HEIF (the iPhone default) is converted to JPEG on
 * the device before upload, so only JPEG/PNG/WebP ever reach storage.
 */
const SOURCE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export type AvatarProblem = 'unsupportedType' | 'tooLarge';

export function validateAvatarSource(file: {
  mimeType?: string | null;
  fileSize?: number | null;
}): AvatarProblem | null {
  const type = file.mimeType?.toLowerCase();
  // Some platforms omit the type; the processed result is checked again before upload.
  if (type && !SOURCE_TYPES.has(type)) return 'unsupportedType';
  if (file.fileSize != null && file.fileSize > AVATAR_MAX_SOURCE_BYTES) return 'tooLarge';
  return null;
}

export function validateAvatarUpload(file: {
  mimeType: string;
  byteLength: number;
}): AvatarProblem | null {
  if (!(file.mimeType in EXTENSIONS)) return 'unsupportedType';
  if (file.byteLength === 0 || file.byteLength > AVATAR_MAX_BYTES) return 'tooLarge';
  return null;
}

export function avatarExtension(mimeType: AvatarMimeType): 'jpg' | 'png' | 'webp' {
  return EXTENSIONS[mimeType];
}

/** `<user id>/<random id>.<ext>`: a new object for every picture (no overwrites, no stale caches). */
export function avatarObjectPath(userId: string, fileId: string, mimeType: AvatarMimeType): string {
  return `${userId}/${fileId}.${avatarExtension(mimeType)}`;
}

/** Largest centred square, for platforms without a crop UI (web). */
export function centerSquareCrop(width: number, height: number) {
  const size = Math.floor(Math.min(width, height));
  return {
    originX: Math.floor((width - size) / 2),
    originY: Math.floor((height - size) / 2),
    width: size,
    height: size,
  };
}

/** Decodes base64 (as returned by the image manipulator) into bytes for upload. */
export function base64ToBytes(base64: string): Uint8Array {
  const binary = globalThis.atob(base64.replace(/^data:[^,]*,/, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
