// Cached Google Images friendly proxy for PUBG scrim result posters hosted on Google Drive.
// Route: /poster/<slug>-<driveId>.jpg -> /api/poster?file=<slug>-<driveId>.jpg

const ALLOWED_IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp)(?:;|$)/i;
const DRIVE_ID_EXACT_RE = /^[a-zA-Z0-9_-]{15,60}$/;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function isSafeGoogleHost(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    return (
      h === 'drive.google.com' ||
      h === 'drive.usercontent.google.com' ||
      h.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }

  const rawFile = String(req.query?.file || req.query?.id || '').trim();
  const stripped = rawFile.replace(/\.(?:jpg|jpeg|png|webp)$/i, '');
  const parts = stripped.split('--');
  const driveId = parts[parts.length - 1] || '';
  if (!DRIVE_ID_EXACT_RE.test(driveId)) {
    return res.status(400).json({ error: 'Invalid poster id' });
  }
  // Google lh3 CDN returns inline image bytes reliably without download-attachment headers
  const candidates = [
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}=w1600`,
    `https://drive.google.com/uc?export=view&id=${encodeURIComponent(driveId)}`,
  ];

  for (const upstreamUrl of candidates) {
    try {
      const upstream = await fetch(upstreamUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'SCRIMHUB-ImageProxy/1.0' },
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok || !isSafeGoogleHost(upstream.url || upstreamUrl)) {
        continue;
      }
      const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
      if (!ALLOWED_IMAGE_MIME_RE.test(contentType)) {
        continue;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) {
        return res.status(413).json({ error: 'Image size out of bounds' });
      }
      res.setHeader('Content-Type', contentType.split(';')[0]);
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'public, max-age=604800, s-maxage=2592000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (req.method === 'HEAD') return res.status(200).end();
      return res.status(200).send(buf);
    } catch {
      // Try next candidate
    }
  }

  return res.status(404).json({ error: 'Poster not found' });
}
