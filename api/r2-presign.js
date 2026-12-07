import crypto from 'node:crypto';

const ALLOWED_FOLDERS = new Set([
  'avatars',
  'logos',
  'team-logos',
  'showcase',
  'uploads',
  'receipts',
  'qr-codes',
  'rules',
  'overlay-images',
  'overlay-videos',
  'overlay-fonts',
]);

const ALLOWED_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'pdf',
  'mp4',
  'webm',
  'ttf',
  'otf',
  'woff',
  'woff2',
]);

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  'https://wfktlfhxqebvbwrjgmox.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_mFQtmU1SN-adbcwzvCv0KQ__f-kmmGW';

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function hmacSha256(key, msg) {
  return crypto.createHmac('sha256', key).update(msg).digest();
}

/**
 * Generate an AWS SigV4 presigned PUT URL for Cloudflare R2 (region `auto`, service `s3`)
 * without requiring external AWS SDK dependencies.
 */
export function buildR2PresignedPutUrl({
  accountId,
  accessKeyId,
  secretAccessKey,
  bucketName,
  objectKey,
  expiresSec = 300,
  now = new Date(),
}) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const canonicalUri = `/${[bucketName, ...objectKey.split('/')].map(encodeRfc3986).join('/')}`;

  const queryParams = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSec)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, 'auto');
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

async function verifySupabaseJwt(authHeader) {
  const match = String(authHeader || '').match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user?.id ? user : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicBaseUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicBaseUrl) {
    return res.status(200).json({ configured: false });
  }

  const user = await verifySupabaseJwt(req.headers.authorization);
  if (!user) {
    return res.status(401).json({ error: 'Sila log masuk untuk memuat naik fail.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const { folder, ext, contentType, keyName, sizeBytes } = body || {};

  const safeFolder = ALLOWED_FOLDERS.has(folder) ? folder : null;
  const safeExt = String(ext || '')
    .toLowerCase()
    .replace(/^\./, '');
  if (!safeFolder || !ALLOWED_EXTS.has(safeExt)) {
    return res.status(400).json({ error: 'Folder atau format fail tidak sah.' });
  }

  const size = Number(sizeBytes);
  if (!Number.isFinite(size) || size <= 0 || size > 50 * 1024 * 1024) {
    return res.status(400).json({ error: 'Saiz fail mestilah antara 1B hingga 50MB.' });
  }

  const cleanKey = String(keyName || '')
    .replace(/[^a-zA-Z0-9/_-]/g, '')
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '')
    .slice(0, 80);
  const objectKey = `${safeFolder}/${cleanKey || `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`}.${safeExt}`;

  const uploadUrl = buildR2PresignedPutUrl({
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    objectKey,
  });

  return res.status(200).json({
    configured: true,
    uploadUrl,
    publicUrl: `${publicBaseUrl}/${objectKey}`,
    headers: {
      'Content-Type': String(contentType || 'application/octet-stream'),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
