/** @jest-environment node */
import { beforeEach, expect, it, jest } from '@jest/globals';
import { createHash } from 'node:crypto';

import endpoint from '../../../api/auth/accept-shared-invite';
import { createAdminClient, serverConfigurationReady } from '../../../api/push/server';

jest.mock('../../../api/push/server', () => ({
  ...jest.requireActual<typeof import('../../../api/push/server')>('../../../api/push/server'),
  createAdminClient: jest.fn(),
  serverConfigurationReady: jest.fn(() => true),
}));

const invite = { kind: 'student', token: 'a'.repeat(64), email: 'aluna@example.test', fullName: 'Aluna de teste', password: 'senha-ficticia' };

function submit(body: object) {
  return endpoint.fetch(new Request('https://samera.example.test/api/auth/accept-shared-invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

function adminWithInvite(invitation: object | null) {
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    gt: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(async () => ({ data: invitation, error: null })),
  };
  const createUser = jest.fn(async (_attributes: object) => ({ error: null }));
  const from = jest.fn((_table: string) => query);
  jest.mocked(createAdminClient).mockReturnValue({ from, auth: { admin: { createUser } } } as never);
  return { query, createUser, from };
}

beforeEach(() => { jest.clearAllMocks(); });

it('creates a student account only after checking the token, email and invitation state', async () => {
  const { query, createUser, from } = adminWithInvite({ id: 'invitation' });
  const response = await submit(invite);

  expect(response.status).toBe(201);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ created: true });
  expect(from).toHaveBeenCalledWith('student_invites');
  expect(query.eq).toHaveBeenCalledWith('token_hash', createHash('sha256').update(invite.token).digest('hex'));
  expect(query.eq).toHaveBeenCalledWith('email', invite.email);
  expect(query.eq).toHaveBeenCalledWith('delivery_mode', 'assisted');
  expect(query.gt).toHaveBeenCalledWith('expires_at', expect.any(String));
  expect(query.is).toHaveBeenCalledWith('accepted_at', null);
  expect(query.is).toHaveBeenCalledWith('revoked_at', null);
  expect(createUser).toHaveBeenCalledWith({ email: invite.email, password: invite.password, email_confirm: true, user_metadata: { full_name: invite.fullName } });
});

it('does not create an account when the staff invitation is absent, expired or revoked', async () => {
  const { createUser, from } = adminWithInvite(null);

  expect((await submit({ ...invite, kind: 'staff' })).status).toBe(404);
  expect(from).toHaveBeenCalledWith('staff_invites');
  expect(createUser).not.toHaveBeenCalled();
});

it('rejects malformed tokens and unavailable server configuration before contacting Auth', async () => {
  expect((await submit({ ...invite, token: 'invalid' })).status).toBe(400);
  jest.mocked(serverConfigurationReady).mockReturnValueOnce(false);
  expect((await submit(invite)).status).toBe(503);
  expect(createAdminClient).not.toHaveBeenCalled();
});
