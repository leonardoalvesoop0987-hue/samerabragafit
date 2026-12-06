import { ProtectedArea } from '@/features/auth/protected-area';
import { PrivacyScreen } from '@/features/account/privacy-screen';
import { useAuth } from '@/features/auth/auth-context';
import { ActivityIndicator, Text, View } from 'react-native';
import { colors } from '@/constants/theme';

export default function PrivacyRoute() {
  const { area, isLoading } = useAuth();
  if (isLoading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.purple} /><Text>Conferindo acesso…</Text></View>;
  if (!area) return <PrivacyScreen />;
  return <ProtectedArea expected={area}><PrivacyScreen /></ProtectedArea>;
}
