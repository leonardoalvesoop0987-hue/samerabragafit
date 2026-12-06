import { ProtectedArea } from '@/features/auth/protected-area';
import { useAuth } from '@/features/auth/auth-context';
import { FilesScreen } from '@/features/account/files-screen';

export default function FilesRoute() {
  const { area } = useAuth();
  return area ? <ProtectedArea expected={area}><FilesScreen /></ProtectedArea> : <FilesScreen />;
}
