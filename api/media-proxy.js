const ALLOWED_IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp|gif)(?:;|$)/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function isAllowedMediaHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  if (host === 'wfktlfhxqebvbwrjgmox.supabase.co') return true;
  if (host.endsWith('.r2.dev')) return true;
  const r2Public = process.env.R2_PUBLIC_URL?.trim();
  if (r2Public) {
    try {
      if (new URL(r2Public).hostname.toLowerCase() === host) return true;
    } catch {
      // Ignore invalid env URL
    }
  }
  return false;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawUrl = String(req.query?.url || '').trim();
  if (!rawUrl || rawUrl.length > 1000) {
    return res.status(400).json({ error: 'Missing or invalid url' });
  }

  let target;
  try {
    target = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Malformed url' });
  }

  if (target.protocol !== 'https:' || !isAllowedMediaHost(target.hostname)) {
    return res.status(403).json({ error: 'Host not allowed' });
  }

  try {
    const upstream = await fetch(target.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}` });
    }
    const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIME_RE.test(contentType)) {
      return res.status(415).json({ error: 'Unsupported media content-type' });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: 'Image size out of bounds' });
    }

    res.setHeader('Content-Type', contentType.split(';')[0]);
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(502).json({ error: err?.message || 'Proxy fetch failed' });
  }
}
