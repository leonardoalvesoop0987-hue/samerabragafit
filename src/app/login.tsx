import { useLocalSearchParams } from 'expo-router';
import { AccountEntry } from '@/features/auth/account-entry';
import { LoginScreen } from '@/features/auth/login-screen';

export default function Login() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  return <AccountEntry next={returnTo}><LoginScreen /></AccountEntry>;
}
