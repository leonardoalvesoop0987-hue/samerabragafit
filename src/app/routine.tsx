import { PrivateAreaScreen } from '@/features/auth/private-area-screen';
import { ProtectedArea } from '@/features/auth/protected-area';

export default function PrivateRoutine() {
  return <ProtectedArea expected="coach"><PrivateAreaScreen title="Editor de rotinas" /></ProtectedArea>;
}
