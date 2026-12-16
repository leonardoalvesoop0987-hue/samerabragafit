// A pasted invitation stays in memory while the app opens its acceptance screen.
let pendingToken = '';
let pendingUntil = 0;
export function holdInviteToken(token: string) {
  pendingToken = /^[0-9a-f]{64}$/.test(token) ? token : '';
  pendingUntil = Date.now() + 30 * 60 * 1000;
}
export function hasPendingInviteToken() {
  if (Date.now() > pendingUntil) pendingToken = '';
  return Boolean(pendingToken);
}
export function peekInviteToken() {
  return hasPendingInviteToken() ? pendingToken : '';
}
export function takeInviteToken() {
  const token = hasPendingInviteToken() ? pendingToken : '';
  pendingToken = '';
  return token;
}
export function webInviteUrl(origin: string, token: string) {
  return `${origin.replace(/\/$/, '')}/accept-invite#token=${encodeURIComponent(token)}`;
}
