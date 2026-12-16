/** @jest-environment node */
import { beforeEach, expect, it, jest } from '@jest/globals';

import endpoint from '../../../api/auth/request-student-access';
import { createAdminClient, requiredSetting, serverConfigurationReady } from '../../../api/push/server';

jest.mock('../../../api/push/server', () => ({
  ...jest.requireActual<typeof import('../../../api/push/server')>('../../../api/push/server'),
  createAdminClient: jest.fn(),
  requiredSetting: jest.fn(),
  serverConfigurationReady: jest.fn(() => true),
}));

const workspace = '72000000-0000-0000-0000-000000000001';
const origin = 'https://samera-braga-treinos.vercel.app';

function submit(body: string, requestOrigin = origin) {
  return endpoint.fetch(new Request(origin + '/api/auth/request-student-access', {
    method: 'POST',
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json', 'x-vercel-forwarded-for': '192.0.2.1' },
    body,
  }));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(requiredSetting).mockImplementation((name) => ({
    STUDENT_ACCESS_WORKSPACE_ID: workspace,
    STUDENT_ACCESS_RATE_LIMIT_SECRET: 'test-only-secret',
  } as Record<string, string>)[name] ?? null);
});

it('submits normalized data with an irreversible rate key and a neutral response', async () => {
  const rpc = jest.fn(async (_name: string, _args: object) => ({ error: null }));
  jest.mocked(createAdminClient).mockReturnValue({ rpc } as never);
  const response = await submit(JSON.stringify({ name: '  Aluna Teste  ', email: '  ALUNA@example.test ' }));
  expect(response.status).toBe(202);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ received: true });
  expect(rpc).toHaveBeenCalledWith('submit_student_access_request', {
    target_workspace: workspace, student_name: 'Aluna Teste', student_email: 'aluna@example.test',
    rate_key: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain('192.0.2.1');
});

it('rejects untrusted origins, invalid data and oversized requests before accessing the database', async () => {
  expect((await submit('{}', 'https://untrusted.example')).status).toBe(403);
  expect((await submit('{')).status).toBe(400);
  expect((await submit(JSON.stringify({ name: 'A', email: 'invalid' }))).status).toBe(400);
  expect((await submit('x'.repeat(2049))).status).toBe(413);
  expect(createAdminClient).not.toHaveBeenCalled();
});

it('does not accept requests when the server is unavailable', async () => {
  jest.mocked(serverConfigurationReady).mockReturnValueOnce(false);
  expect((await submit(JSON.stringify({ name: 'Aluna Teste', email: 'aluna@example.test' }))).status).toBe(503);
  expect(createAdminClient).not.toHaveBeenCalled();
});
