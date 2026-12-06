import { ProtectedArea } from '@/features/auth/protected-area';
import { useAuth } from '@/features/auth/auth-context';
import { AssessmentsScreen } from '@/features/account/assessment-screen';

export default function AssessmentsRoute() {
  const { area } = useAuth();
  return area ? <ProtectedArea expected={area}><AssessmentsScreen /></ProtectedArea> : <AssessmentsScreen />;
}
