import { ProtectedArea } from '@/features/auth/protected-area';
import { useAuth } from '@/features/auth/auth-context';
import { NotificationsScreen } from '@/features/account/notifications-screen';

export default function NotificationsRoute() {
  const { area } = useAuth();
  return area ? <ProtectedArea expected={area}><NotificationsScreen /></ProtectedArea> : <NotificationsScreen />;
}
