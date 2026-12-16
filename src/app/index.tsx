import PublicWelcomeScreen from '@/features/auth/public-welcome-screen';
import { AccountEntry } from '@/features/auth/account-entry';

export default function Index() {
  return <AccountEntry><PublicWelcomeScreen /></AccountEntry>;
}
