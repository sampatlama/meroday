import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { createChunkedStorage, type AsyncStorageLike } from './chunkedStorage';

/**
 * Persistent storage for secrets (the auth session) and small preferences.
 * Native: Keychain / Keystore via SecureStore, chunked. Web (dev preview only): localStorage.
 */
function createWebStorage(): AsyncStorageLike {
  const store = (): Storage | undefined =>
    typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage;
  return {
    getItem: async (key) => store()?.getItem(key) ?? null,
    setItem: async (key, value) => store()?.setItem(key, value),
    removeItem: async (key) => store()?.removeItem(key),
  };
}

export const secureStorage: AsyncStorageLike =
  Platform.OS === 'web'
    ? createWebStorage()
    : createChunkedStorage({
        getItemAsync: (key) => SecureStore.getItemAsync(key),
        setItemAsync: (key, value) =>
          SecureStore.setItemAsync(key, value, {
            keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
          }),
        deleteItemAsync: (key) => SecureStore.deleteItemAsync(key),
      });
