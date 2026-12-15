import { ProtectedArea } from '@/features/auth/protected-area';
import { CoachSettingsScreen } from '@/features/account/settings-screens';

export default function CoachSettingsRoute() {
  return <ProtectedArea expected="coach" returnTo="/coach-settings"><CoachSettingsScreen /></ProtectedArea>;
}
