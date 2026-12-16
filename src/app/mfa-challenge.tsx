import { Redirect, useLocalSearchParams } from 'expo-router';
import { AccountEntry } from '@/features/auth/account-entry';

export default function MfaChallengeRoute() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  return <AccountEntry next={next}><Redirect href="/login" /></AccountEntry>;
}
