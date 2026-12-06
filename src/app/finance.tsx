import { ProtectedArea } from '@/features/auth/protected-area';
import { CoachFinanceScreen } from '@/features/account/finance-screens';

export default function FinanceRoute() {
  return <ProtectedArea expected="coach"><CoachFinanceScreen /></ProtectedArea>;
}
