import type { SupabaseClient } from '@supabase/supabase-js';

export type CoachMfaState = 'setup-required' | 'challenge-required' | 'ready';

export async function getCoachMfaState(client: SupabaseClient): Promise<CoachMfaState> {
  const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
  if (factorsError) throw factorsError;
  if (!factors.totp.some((factor) => factor.status === 'verified')) return 'setup-required';

  const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) throw assuranceError;
  return assurance.currentLevel === 'aal2' ? 'ready' : 'challenge-required';
}
