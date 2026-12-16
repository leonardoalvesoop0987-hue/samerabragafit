import { Platform } from 'react-native';
export const studentInviteEmailEnabled = process.env.EXPO_PUBLIC_STUDENT_INVITE_EMAIL_ENABLED === 'true';

export function authApiPath(path: string) {
  const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_PWA_URL ?? 'https://samera-braga-treinos.vercel.app').replace(/\/$/, '');
  return `${base}/api/auth/${path}`;
}
export async function getStudentInviteMode(token: string): Promise<'assisted' | 'email'> {
  const response = await fetch(authApiPath('student-invite-mode'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  });
  const result = await response.json() as { mode?: string };
  if (!response.ok || (result.mode !== 'assisted' && result.mode !== 'email')) throw new Error('Convite indisponível.');
  return result.mode;
}
export async function sendStudentInviteEmail(token: string, accessToken: string) {
  const response = await fetch(authApiPath('send-student-invite'), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) throw new Error('Envio indisponível. Confira a configuração e aguarde um minuto antes de tentar novamente.');
}
export function tokenFromInviteUrl(link: string) {
  try {
    const url = new URL(link);
    return url.searchParams.get('token') ?? new URLSearchParams(url.hash.slice(1)).get('token') ?? '';
  } catch { return ''; }
}
