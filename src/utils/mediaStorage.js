import { supabase } from '../supabaseClient';

/**
 * Upload a media File/Blob using the hybrid storage pipeline:
 * 1. Try Cloudflare R2 direct PUT via `/api/r2-presign` (0 egress fee).
 * 2. Fall back seamlessly to Supabase Storage `scrim-assets` when R2 env vars
 *    are not yet configured or running in standalone Vite dev without `/api/`.
 */
export async function uploadHybridMedia({
  fileOrBlob,
  folder,
  ext,
  contentType,
  keyName,
  accessToken,
  supabasePath,
}) {
  if (!fileOrBlob) return null;

  const resolvedType = contentType || fileOrBlob.type || 'application/octet-stream';

  if (accessToken && typeof fetch === 'function') {
    try {
      const presignRes = await fetch('/api/r2-presign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          folder,
          ext,
          contentType: resolvedType,
          keyName,
          sizeBytes: fileOrBlob.size || fileOrBlob.byteLength || 0,
        }),
      });

      const contentTypeHeader = presignRes.headers.get('content-type') || '';
      if (presignRes.ok && contentTypeHeader.includes('application/json')) {
        const meta = await presignRes.json();
        if (meta?.configured && meta.uploadUrl && meta.publicUrl) {
          const putRes = await fetch(meta.uploadUrl, {
            method: 'PUT',
            headers: meta.headers || { 'Content-Type': resolvedType },
            body: fileOrBlob,
          });
          if (!putRes.ok) {
            throw new Error(`Muat naik Cloudflare R2 gagal (HTTP ${putRes.status})`);
          }
          return meta.publicUrl;
        }
      }
    } catch (err) {
      // Only propagate explicit R2 upload rejection; fall back when R2/API endpoint is unavailable
      if (err?.message?.includes('Cloudflare R2 gagal')) {
        throw err;
      }
    }
  }

  const targetPath = supabasePath || `${folder}/${keyName}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('scrim-assets')
    .upload(targetPath, fileOrBlob, {
      contentType: resolvedType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (
    uploadError &&
    uploadError.statusCode !== '409' &&
    !/already exists|duplicate/i.test(String(uploadError.message || ''))
  ) {
    throw uploadError;
  }

  const { data } = supabase.storage.from('scrim-assets').getPublicUrl(targetPath);
  return data.publicUrl;
}
