import { createClient, type User } from '@supabase/supabase-js';

const authOptions = {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
};

export function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

export function requiredSetting(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

export function serverConfigurationReady() {
  return Boolean(
    requiredSetting('EXPO_PUBLIC_SUPABASE_URL')
    && requiredSetting('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
    && requiredSetting('SUPABASE_SERVICE_ROLE_KEY'),
  );
}

export function createAdminClient() {
  const url = requiredSetting('EXPO_PUBLIC_SUPABASE_URL');
  const key = requiredSetting('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Server configuration unavailable.');
  return createClient(url, key, authOptions);
}

export async function authenticatedUser(request: Request): Promise<User | null> {
  const url = requiredSetting('EXPO_PUBLIC_SUPABASE_URL');
  const key = requiredSetting('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  const authorization = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!url || !key || !match) return null;

  try {
    const client = createClient(url, key, authOptions);
    const { data, error } = await client.auth.getUser(match[1]);
    return error ? null : data.user;
  } catch {
    return null;
  }
}

export async function readSmallJson(request: Request): Promise<unknown | null> {
  const raw = await request.text();
  if (raw.length > 8192) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}
