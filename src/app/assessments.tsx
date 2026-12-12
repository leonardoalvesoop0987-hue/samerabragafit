import { ProtectedArea } from '@/features/auth/protected-area';
import { AssessmentsScreen } from '@/features/account/assessment-screen';

export default function AssessmentsRoute() {
  return <ProtectedArea allowed={['coach', 'student']} returnTo="/assessments"><AssessmentsScreen /></ProtectedArea>;
}
