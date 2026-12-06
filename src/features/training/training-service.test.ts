import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import { addCatalogExercise, parseMediaSource } from './training-service';

describe('addCatalogExercise', () => {
  it('uses the workspace exercise record returned by the existing RPC', async () => {
    const rpc = jest.fn<(name: string, args: Record<string, string>) => Promise<{ data: string; error: null }>>()
      .mockResolvedValue({ data: 'id-created', error: null });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(addCatalogExercise(client, 'workspace', 'Cadeira extensora')).resolves.toEqual({
      id: 'id-created', name: 'Cadeira extensora', instructions: '', training_exercise_media: [],
    });
    expect(rpc).toHaveBeenCalledWith('create_training_exercise', {
      target_workspace: 'workspace', exercise_name: 'Cadeira extensora', exercise_instructions: '',
    });
  });

  it('reuses a workspace exercise created by a competing request', async () => {
    const existing = { id: 'id-existing', name: 'Cadeira extensora', instructions: 'Orientação da personal', training_exercise_media: [] };
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      order: jest.fn(async () => ({ data: [existing], error: null })),
    };
    const client = {
      rpc: jest.fn(async () => ({ data: null, error: { code: '23505', message: 'duplicate' } })),
      from: jest.fn(() => query),
    } as unknown as SupabaseClient;
    await expect(addCatalogExercise(client, 'workspace', 'Cadeira Extensora')).resolves.toEqual(existing);
    expect(query.eq).toHaveBeenCalledWith('workspace_id', 'workspace');
  });
});

const validCases: Array<[string, { provider: 'youtube'; videoId: string } | { provider: 'mp4'; url: string }]> = [
  ['https://youtube.com/shorts/AbCdEf123_0', { provider: 'youtube', videoId: 'AbCdEf123_0' }],
  ['https://www.youtube.com/watch?v=AbCdEf123_0&t=20', { provider: 'youtube', videoId: 'AbCdEf123_0' }],
  ['https://youtu.be/AbCdEf123_0', { provider: 'youtube', videoId: 'AbCdEf123_0' }],
  ['https://cdn.example.com/demo.mp4?token=fixture', { provider: 'mp4', url: 'https://cdn.example.com/demo.mp4?token=fixture' }],
];

describe('parseMediaSource', () => {
  it.each(validCases)('accepts supported media links: %s', (input, expected) => {
    expect(parseMediaSource(input)).toEqual(expected);
  });

  it.each([
    'http://youtube.com/watch?v=AbCdEf123_0',
    'https://youtube.com/watch?v=short',
    'https://youtube.com.evil.test/shorts/AbCdEf123_0',
    'https://cdn.example.com/video.mov',
    'javascript:alert(1)',
  ])('rejects unsupported or unsafe links: %s', (input) => {
    expect(parseMediaSource(input)).toBeNull();
  });
});
