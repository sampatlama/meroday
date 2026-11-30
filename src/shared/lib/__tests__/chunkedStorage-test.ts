import { createChunkedStorage, sanitizeKey, type KeyValueBackend } from '../chunkedStorage';

function memoryBackend() {
  const map = new Map<string, string>();
  const backend: KeyValueBackend = {
    getItemAsync: async (k) => map.get(k) ?? null,
    setItemAsync: async (k, v) => {
      if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid key ${k}`);
      map.set(k, v);
    },
    deleteItemAsync: async (k) => {
      map.delete(k);
    },
  };
  return { map, backend };
}

describe('createChunkedStorage', () => {
  it('round-trips values larger than one chunk (e.g. a Supabase session)', async () => {
    const { map, backend } = memoryBackend();
    const storage = createChunkedStorage(backend, 10);
    const value = JSON.stringify({ access_token: 'x'.repeat(45), refresh_token: 'r' });
    await storage.setItem('sb-127-auth-token', value);
    expect(await storage.getItem('sb-127-auth-token')).toBe(value);
    expect(map.get('sb-127-auth-token.n')).toBe(String(Math.ceil(value.length / 10)));
  });

  it('removes stale chunks when a shorter value overwrites a longer one', async () => {
    const { map, backend } = memoryBackend();
    const storage = createChunkedStorage(backend, 4);
    await storage.setItem('k', 'abcdefghijkl'); // 3 chunks
    await storage.setItem('k', 'ab'); // 1 chunk
    expect(await storage.getItem('k')).toBe('ab');
    expect([...map.keys()].sort()).toEqual(['k.0', 'k.n']);
  });

  it('removes every chunk on removeItem (sign-out leaves nothing behind)', async () => {
    const { map, backend } = memoryBackend();
    const storage = createChunkedStorage(backend, 4);
    await storage.setItem('session', 'abcdefghijkl');
    await storage.removeItem('session');
    expect(await storage.getItem('session')).toBeNull();
    expect(map.size).toBe(0);
  });

  it('returns null for missing keys and torn writes', async () => {
    const { map, backend } = memoryBackend();
    const storage = createChunkedStorage(backend, 4);
    expect(await storage.getItem('nothing')).toBeNull();
    await storage.setItem('k', 'abcdefgh');
    map.delete('k.1');
    expect(await storage.getItem('k')).toBeNull();
  });

  it('stores empty strings', async () => {
    const { backend } = memoryBackend();
    const storage = createChunkedStorage(backend);
    await storage.setItem('empty', '');
    expect(await storage.getItem('empty')).toBe('');
  });

  it('sanitizes keys for SecureStore', async () => {
    expect(sanitizeKey('sb-127.0.0.1:54321-auth/token')).toBe('sb-127.0.0.1_54321-auth_token');
    const { backend } = memoryBackend();
    const storage = createChunkedStorage(backend);
    await storage.setItem('a:b/c', 'v');
    expect(await storage.getItem('a:b/c')).toBe('v');
  });

  it('rejects invalid chunk sizes', () => {
    expect(() => createChunkedStorage(memoryBackend().backend, 0)).toThrow(RangeError);
  });
});
