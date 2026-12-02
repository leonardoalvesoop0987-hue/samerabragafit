import { Redirect } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import type { AccountArea } from './account-area';
import { useAuth } from './auth-context';

export function ProtectedArea({ expected, children }: PropsWithChildren<{ expected: AccountArea }>) {
  const { session, isLoading, area, mfaState } = useAuth();

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator color={colors.purple} /><Text style={styles.label}>Conferindo seu acesso…</Text></View>;
  }

  if (!session || !area) return <Redirect href="/login" />;
  if (area !== expected) return <Redirect href={area === 'coach' ? '/(coach)' : '/(student)'} />;
  if (expected === 'coach' && mfaState !== 'ready') return <Redirect href={mfaState === 'setup-required' ? '/mfa-enroll' : '/mfa-challenge'} />;
  return children;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.canvas },
  label: { color: colors.muted, fontSize: 14 },
});
