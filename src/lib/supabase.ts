import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

import { splitSecureValue } from './secure-chunks';
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from './supabase.shared';

const MANIFEST_SUFFIX = '.__secure_manifest';
let generation = 0;

type Manifest = { version: string; count: number };

function manifestKey(key: string) {
  return `${key}${MANIFEST_SUFFIX}`;
}

function partKey(key: string, version: string, index: number) {
  return `${key}.__secure_${version}_${index}`;
}

async function readManifest(key: string): Promise<Manifest | null> {
  const value = await SecureStore.getItemAsync(manifestKey(key));
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<Manifest>;
    if (typeof parsed.version !== 'string' || !Number.isInteger(parsed.count) || (parsed.count ?? 0) < 1) return null;
    return { version: parsed.version, count: parsed.count as number };
  } catch {
    return null;
  }
}

async function removeParts(key: string, manifest: Manifest) {
  await Promise.all(Array.from({ length: manifest.count }, (_, index) =>
    SecureStore.deleteItemAsync(partKey(key, manifest.version, index))));
}

const secureStorage = {
  async getItem(key: string) {
    const manifest = await readManifest(key);
    if (!manifest) return SecureStore.getItemAsync(key);
    const parts = await Promise.all(Array.from({ length: manifest.count }, (_, index) =>
      SecureStore.getItemAsync(partKey(key, manifest.version, index))));
    if (parts.some((part) => part === null)) return null;
    return parts.join('');
  },

  async setItem(key: string, value: string) {
    const previousManifest = await readManifest(key);
    const version = `${Date.now().toString(36)}_${(generation++).toString(36)}`;
    const parts = splitSecureValue(value);

    try {
      await Promise.all(parts.map((part, index) =>
        SecureStore.setItemAsync(partKey(key, version, index), part)));
      await SecureStore.setItemAsync(manifestKey(key), JSON.stringify({ version, count: parts.length }));
    } catch (error) {
      await removeParts(key, { version, count: parts.length });
      throw error;
    }

    if (previousManifest) await removeParts(key, previousManifest);
    await SecureStore.deleteItemAsync(key);
  },

  async removeItem(key: string) {
    const manifest = await readManifest(key);
    if (manifest) await removeParts(key, manifest);
    await SecureStore.deleteItemAsync(manifestKey(key));
    await SecureStore.deleteItemAsync(key);
  },
};

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  client ??= createClient(supabaseUrl, supabasePublishableKey, {
    global: {
      fetch: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const privateIntake = /\/rest\/v1\/(student_intake_profiles|workspace_intake_settings|student_access_requests|rpc\/save_my_student_intake)(?:\?|$)/.test(url);
        return fetch(input, privateIntake ? { ...init, cache: 'no-store' } : init);
      },
    },
    auth: {
      storage: secureStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}

export { isSupabaseConfigured };
