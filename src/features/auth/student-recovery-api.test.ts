/** @jest-environment node */
import { beforeEach, expect, it, jest } from '@jest/globals';
import { createClient } from '@supabase/supabase-js';

import endpoint from '../../../api/auth/student-recovery-link';
import { createAdminClient } from '../../../api/push/server';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('../../../api/push/server', () => ({
  ...jest.requireActual<typeof import('../../../api/push/server')>('../../../api/push/server'),
  createAdminClient: jest.fn(),
  requiredSetting: jest.fn(() => 'https://samera.example.test'),
  serverConfigurationReady: jest.fn(() => true),
}));

const studentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function requestLink() {
  return endpoint.fetch(new Request('https://samera.example.test/api/auth/student-recovery-link', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentId }),
  }));
}

function authenticate(aal: 'aal1' | 'aal2') {
  const getClaims = jest.fn(async () => ({ data: { claims: { sub: 'owner-id', aal } }, error: null }));
  jest.mocked(createClient).mockReturnValue({ auth: { getClaims } } as never);
}

function database(isOwner: boolean, linked: boolean) {
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn<() => Promise<{ data: unknown; error: null }>>()
      .mockResolvedValueOnce({ data: isOwner ? { id: 'workspace-id' } : null, error: null })
      .mockResolvedValueOnce({ data: linked ? { profile_id: 'student-profile' } : null, error: null }),
  };
  const generateLink = jest.fn(async (_parameters: object) => ({ data: { properties: { hashed_token: 'test-token-hash' } }, error: null }));
  const getUserById = jest.fn(async (_id: string) => ({ data: { user: { email: 'aluna@example.test' } }, error: null }));
  jest.mocked(createAdminClient).mockReturnValue({ from: jest.fn(() => query), auth: { admin: { generateLink, getUserById } } } as never);
  return { query, generateLink, getUserById };
}

beforeEach(() => { jest.clearAllMocks(); });

it('stops when the active student does not belong to the owner', async () => {
  authenticate('aal1');
  const { query, generateLink } = database(true, false);
  expect((await requestLink()).status).toBe(404);
  expect(query.eq).toHaveBeenCalledWith('workspace_id', 'workspace-id');
  expect(generateLink).not.toHaveBeenCalled();
});

it('returns a recovery link to the owner without initiating an email', async () => {
  authenticate('aal1');
  const { generateLink, getUserById } = database(true, true);
  const response = await requestLink();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(getUserById).toHaveBeenCalledWith('student-profile');
  expect(generateLink).toHaveBeenCalledWith({
    type: 'recovery', email: 'aluna@example.test',
  });
  expect(await response.json()).toEqual({ link: 'https://samera.example.test/auth/callback?next=%2Freset-password#type=recovery&token_hash=test-token-hash' });
});

it('rejects a missing session before querying the workspace', async () => {
  const response = await endpoint.fetch(new Request('https://samera.example.test/api/auth/student-recovery-link', {
    method: 'POST', body: JSON.stringify({ studentId }),
  }));
  expect(response.status).toBe(401);
  expect(createAdminClient).not.toHaveBeenCalled();
});

it('rejects team members and students without an owned workspace', async () => {
  authenticate('aal1');
  const { generateLink } = database(false, true);
  expect((await requestLink()).status).toBe(403);
  expect(generateLink).not.toHaveBeenCalled();
});
