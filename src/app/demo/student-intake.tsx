import { Redirect } from 'expo-router';
import { StudentIntakePreview } from '@/features/intake/student-intake-screen';

export default function IntakePreview() {
  return __DEV__ ? <StudentIntakePreview /> : <Redirect href="/" />;
}
