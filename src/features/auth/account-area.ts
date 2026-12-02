import type { SupabaseClient } from '@supabase/supabase-js';

export type AccountArea = 'coach' | 'student';

export async function resolveAccountArea(client: SupabaseClient, userId: string): Promise<AccountArea | null> {
  if (!userId) return null;
  const { data, error } = await client.rpc('get_my_account_area');
  if (error) throw error;
  return data === 'coach' || data === 'student' ? data : null;
}
