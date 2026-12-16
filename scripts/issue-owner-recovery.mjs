// Run only by an authorized administrator after verifying the owner's identity.
// The one-time link is copied to the Windows clipboard and never printed.
import { createClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publicUrl = process.env.PWA_PUBLIC_URL;
if (!url || !key || !publicUrl) throw new Error('Configure as variáveis de servidor no ambiente privado.');
const origin = new URL(publicUrl);
if (origin.protocol !== 'https:' || origin.username || origin.password) throw new Error('PWA_PUBLIC_URL precisa ser HTTPS.');
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const prompt = createInterface({ input: stdin, output: stdout });
try {
  const ownerId = (await prompt.question('ID da titular já identificada no Auth: ')).trim();
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(ownerId)) throw new Error('ID inválido.');
  const [{ data: workspace, error: workspaceError }, { data: user, error: userError }] = await Promise.all([
    client.from('workspaces').select('id').eq('owner_id', ownerId).maybeSingle(),
    client.auth.admin.getUserById(ownerId),
  ]);
  if (workspaceError || userError || !workspace || !user.user?.email) throw new Error('Titular ou consultoria não encontrada.');
  stdout.write(`E-mail cadastrado da titular: ${user.user.email}\n`);
  const answer = await prompt.question('Após verificar a identidade e o canal privado, digite CONFIRMAR IDENTIDADE: ');
  if (answer.trim() !== 'CONFIRMAR IDENTIDADE') throw new Error('Operação cancelada.');
  const { data, error } = await client.auth.admin.generateLink({ type: 'recovery', email: user.user.email });
  if (error || !data.properties?.hashed_token) throw new Error('Não foi possível gerar o link.');
  const link = new URL('/auth/callback?next=%2Freset-password', origin.origin);
  link.hash = new URLSearchParams({ type: 'recovery', token_hash: data.properties.hashed_token }).toString();
  const copied = spawnSync('clip.exe', { input: link.toString(), encoding: 'utf8', windowsHide: true });
  if (copied.error || copied.status !== 0) throw new Error('Não foi possível copiar. Gere outro link após verificar o acesso ao clipboard.');
  stdout.write('Link copiado. Envie pelo canal privado verificado e limpe o clipboard após o envio.\n');
} finally { prompt.close(); }
