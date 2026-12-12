import { ProtectedArea } from '@/features/auth/protected-area';
import { FilesScreen } from '@/features/account/files-screen';

export default function FilesRoute() {
  return <ProtectedArea allowed={['coach', 'student']} returnTo="/files"><FilesScreen /></ProtectedArea>;
}
