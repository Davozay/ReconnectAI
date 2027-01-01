/* Secure key-value storage for the Supabase auth session.
   Native: expo-secure-store (iOS Keychain / Android Keystore), so the
   session token lives in encrypted hardware-backed storage instead of
   plain AsyncStorage. Web: AsyncStorage, since SecureStore is native-only.

   SecureStore rejects large values on some platforms (~2KB), while a
   session JSON can be bigger — so values are split into small chunks
   under numbered keys. Sessions saved by older builds under plain
   AsyncStorage migrate over silently on first read. */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const CHUNK_SIZE = 2000;
const MAX_CHUNKS = 100;

/* SecureStore keys allow only alphanumerics plus ".", "-", "_". */
const sanitizeKey = (key: string) => key.replace(/[^a-zA-Z0-9._-]/g, '_');

const chunkKey = (key: string, index: number) => `${sanitizeKey(key)}_${index}`;

async function secureGet(key: string): Promise<string | null> {
  const first = await SecureStore.getItemAsync(chunkKey(key, 0));
  if (first == null) return null;
  let value = first;
  for (let i = 1; i < MAX_CHUNKS; i++) {
    const next = await SecureStore.getItemAsync(chunkKey(key, i));
    if (next == null) break;
    value += next;
  }
  return value;
}

async function secureSet(key: string, value: string): Promise<void> {
  const count = Math.max(1, Math.ceil(value.length / CHUNK_SIZE));
  for (let i = 0; i < count; i++) {
    await SecureStore.setItemAsync(
      chunkKey(key, i),
      value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    );
  }
  // Prune chunks left over from a longer previous value.
  for (let i = count; i < MAX_CHUNKS; i++) {
    const stale = await SecureStore.getItemAsync(chunkKey(key, i));
    if (stale == null) break;
    await SecureStore.deleteItemAsync(chunkKey(key, i));
  }
}

async function secureRemove(key: string): Promise<void> {
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const existing = await SecureStore.getItemAsync(chunkKey(key, i));
    if (existing == null) break;
    await SecureStore.deleteItemAsync(chunkKey(key, i));
  }
}

const useSecureStore = Platform.OS !== 'web';

/* One-time upgrade path: pull the legacy plain-text session into the
   vault on first read, then delete the old copy. Failures fall through
   to signed-out rather than crashing startup. */
async function migrateFromLegacy(key: string): Promise<string | null> {
  try {
    const legacy = await AsyncStorage.getItem(key);
    if (legacy == null) return null;
    await secureSet(key, legacy);
    await AsyncStorage.removeItem(key).catch(() => {});
    return legacy;
  } catch {
    return null;
  }
}

/* Drop-in Supabase auth storage adapter (getItem/setItem/removeItem). */
export const secureStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (!useSecureStore) return AsyncStorage.getItem(key);
    const value = await secureGet(key);
    if (value != null) return value;
    return migrateFromLegacy(key);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (!useSecureStore) {
      await AsyncStorage.setItem(key, value);
      return;
    }
    await secureSet(key, value);
    await AsyncStorage.removeItem(key).catch(() => {});
  },
  removeItem: async (key: string): Promise<void> => {
    if (!useSecureStore) {
      await AsyncStorage.removeItem(key);
      return;
    }
    await secureRemove(key);
    await AsyncStorage.removeItem(key).catch(() => {});
  },
};
