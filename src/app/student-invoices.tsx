import { ProtectedArea } from '@/features/auth/protected-area';
import { StudentInvoicesScreen } from '@/features/account/finance-screens';

export default function StudentInvoicesRoute() {
  return <ProtectedArea expected="student" returnTo="/student-invoices"><StudentInvoicesScreen /></ProtectedArea>;
}
