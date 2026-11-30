/**
 * Async key-value storage that splits large values into chunks.
 *
 * Expo SecureStore (iOS Keychain / Android Keystore) is the right place for auth tokens,
 * but values above ~2 KB are not reliable there, and a Supabase session is larger.
 * This adapter stores `<key>.n` (chunk count) and `<key>.0 … <key>.n-1`.
 */
export interface KeyValueBackend {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const DEFAULT_CHUNK_SIZE = 1800;

/** SecureStore keys may only contain alphanumerics, ".", "-" and "_". */
export function sanitizeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

export function createChunkedStorage(
  backend: KeyValueBackend,
  chunkSize: number = DEFAULT_CHUNK_SIZE,
): AsyncStorageLike {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new RangeError('chunkSize must be a positive integer');
  }

  const countKey = (key: string) => `${sanitizeKey(key)}.n`;
  const chunkKey = (key: string, index: number) => `${sanitizeKey(key)}.${index}`;

  async function readCount(key: string): Promise<number> {
    const raw = await backend.getItemAsync(countKey(key));
    const count = raw === null ? 0 : Number(raw);
    return Number.isInteger(count) && count > 0 ? count : 0;
  }

  async function removeItem(key: string): Promise<void> {
    const count = await readCount(key);
    await backend.deleteItemAsync(countKey(key));
    await Promise.all(
      Array.from({ length: count }, (_, i) => backend.deleteItemAsync(chunkKey(key, i))),
    );
  }

  return {
    async getItem(key) {
      const count = await readCount(key);
      if (count === 0) return null;
      const parts = await Promise.all(
        Array.from({ length: count }, (_, i) => backend.getItemAsync(chunkKey(key, i))),
      );
      // A missing chunk means a torn write; treat the value as absent rather than corrupt.
      if (parts.some((p) => p === null)) return null;
      return parts.join('');
    },

    async setItem(key, value) {
      await removeItem(key);
      const chunks: string[] = [];
      for (let i = 0; i < value.length; i += chunkSize) {
        chunks.push(value.slice(i, i + chunkSize));
      }
      if (chunks.length === 0) chunks.push('');
      await Promise.all(chunks.map((chunk, i) => backend.setItemAsync(chunkKey(key, i), chunk)));
      // Write the count last so readers never see a partially written value.
      await backend.setItemAsync(countKey(key), String(chunks.length));
    },

    removeItem,
  };
}
