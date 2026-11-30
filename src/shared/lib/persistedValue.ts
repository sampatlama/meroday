import { secureStorage } from './secureStorage';

/** A small string preference persisted in secure storage (e.g. the active business). */
export function persistedValue(key: string) {
  return {
    load: async (): Promise<string | null> => {
      try {
        return await secureStorage.getItem(key);
      } catch {
        return null;
      }
    },
    save: async (value: string | null): Promise<void> => {
      try {
        if (value === null) await secureStorage.removeItem(key);
        else await secureStorage.setItem(key, value);
      } catch {
        // Preferences are best-effort; failing to persist must never break the app.
      }
    },
  };
}
