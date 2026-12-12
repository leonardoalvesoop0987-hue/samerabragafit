import { ProtectedArea } from '@/features/auth/protected-area';
import { StudentSettingsScreen } from '@/features/account/settings-screens';

export default function StudentSettingsRoute() {
  return <ProtectedArea expected="student" returnTo="/student-settings"><StudentSettingsScreen /></ProtectedArea>;
}
