import { ProtectedArea } from '@/features/auth/protected-area';
import { NotificationsScreen } from '@/features/account/notifications-screen';

export default function NotificationsRoute() {
  return <ProtectedArea allowed={['coach', 'student']} returnTo="/notifications"><NotificationsScreen /></ProtectedArea>;
}
