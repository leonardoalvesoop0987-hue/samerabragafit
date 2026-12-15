import type { SupabaseClient } from '@supabase/supabase-js';
import { File } from 'expo-file-system';

const bucket = 'private-student-files';

export type PrivateFileAsset = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  file?: { arrayBuffer(): Promise<ArrayBuffer> };
};

export type PrivateFileUpload = {
  studentId: string;
  invoiceId?: string | null;
  category: 'document' | 'assessment_attachment' | 'progress_photo';
  requestId: string;
  asset: PrivateFileAsset;
};

export type InvoiceProof = {
  id: string;
  invoice_id: string;
  file_name: string;
  mime_type: string;
  byte_size: number;
  object_path: string;
  created_at: string;
};

export async function uploadPrivateFile(client: SupabaseClient, values: PrivateFileUpload) {
  const { data, error } = await client.rpc('begin_workspace_file_upload', {
    target_student: values.studentId,
    target_file_name: values.asset.name,
    target_mime_type: values.asset.mimeType,
    target_byte_size: values.asset.size,
    target_category: values.category,
    client_request_id: values.requestId,
    target_invoice: values.invoiceId ?? null,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { id?: string; object_path?: string; upload_status?: 'pending' | 'ready' } | null;
  if (!row?.id || !row.object_path || !row.upload_status) throw new Error('O registro seguro do arquivo não retornou um caminho.');

  if (row.upload_status === 'pending') {
    const content = values.asset.file ? await values.asset.file.arrayBuffer() : await new File(values.asset.uri).arrayBuffer();
    const { error: uploadError } = await client.storage.from(bucket).upload(row.object_path, content, {
      contentType: values.asset.mimeType,
      upsert: true,
    });
    if (uploadError) throw uploadError;
    const { error: completeError } = await client.rpc('complete_workspace_file_upload', { target_file: row.id });
    if (completeError) throw completeError;
  }
  return row.id;
}

export async function listInvoiceProofs(client: SupabaseClient, invoiceIds: string[]) {
  if (invoiceIds.length === 0) return [] as InvoiceProof[];
  const { data, error } = await client.from('workspace_files')
    .select('id,invoice_id,file_name,mime_type,byte_size,object_path,created_at')
    .in('invoice_id', invoiceIds)
    .eq('upload_status', 'ready')
    .is('deleted_at', null)
    .is('deletion_started_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as InvoiceProof[];
}

export async function createPrivateFileUrl(client: SupabaseClient, objectPath: string) {
  const { data, error } = await client.storage.from(bucket).createSignedUrl(objectPath, 60);
  if (error || !data?.signedUrl) throw error ?? new Error('Não foi possível abrir este arquivo.');
  return data.signedUrl;
}
