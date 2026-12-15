import { ProtectedArea } from '@/features/auth/protected-area';
import { CoachTeamScreen } from '@/features/account/team-screen';

export default function TeamRoute() {
  return <ProtectedArea expected="coach" returnTo="/team"><CoachTeamScreen /></ProtectedArea>;
}
