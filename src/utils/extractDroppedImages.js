/**
 * Extracts image File objects from any drag-and-drop event:
 * - Local files from PC Explorer / Desktop
 * - Files dragged from Discord / WhatsApp Desktop
 * - Remote image URLs / data URIs dragged from Discord Web, WhatsApp Web, or any website
 */

function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name || '');
}

function guessExt(mime = '') {
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('svg')) return 'svg';
  return 'jpg';
}

function extractImageUrlsFromTransfer(dt) {
  const urls = [];
  const html = dt.getData?.('text/html') || '';
  if (html) {
    const imgMatches = html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi);
    for (const m of imgMatches) {
      if (m[1]) urls.push(m[1].replace(/&amp;/g, '&'));
    }
  }
  const uriList = dt.getData?.('text/uri-list') || '';
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (/^(https?:|data:image\/|blob:)/i.test(trimmed)) urls.push(trimmed);
    }
  }
  const plain = (dt.getData?.('text/plain') || '').trim();
  if (plain && /^(https?:\/\/|data:image\/)/i.test(plain) && !/\s/.test(plain)) {
    urls.push(plain);
  }
  return Array.from(new Set(urls));
}

async function fetchImageUrlViaBrowserOrLocalProxy(url) {
  if (/^data:image\//i.test(url)) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Data URI tidak sah');
    return resp.blob();
  }
  // 1. Try direct browser fetch first
  try {
    const resp = await fetch(url);
    if (resp.ok) {
      const blob = await resp.blob();
      if (blob.type.startsWith('image/') || blob.size > 64) {
        return blob;
      }
    }
  } catch {
    // Expected on Discord / WhatsApp / Canva CDN due to CORS — fall through to local Rust proxy
  }
  // 2. Zero-CORS local ScrimHub Desktop Rust proxy (127.0.0.1:3030/api/proxy-image)
  const proxyResp = await fetch('http://127.0.0.1:3030/api/proxy-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!proxyResp.ok) {
    throw new Error(`Proxy HTTP ${proxyResp.status}`);
  }
  const blob = await proxyResp.blob();
  if (!blob.type.startsWith('image/')) {
    throw new Error('Pautan bukan fail gambar.');
  }
  return blob;
}

export async function extractImagesFromDropEvent(dataTransfer) {
  const dt = dataTransfer;
  if (!dt) return { files: [], error: '' };

  // 1. Direct File objects (PC File Manager, Discord Desktop, WhatsApp Desktop)
  const directFiles = Array.from(dt.files || []).filter(isImageFile);
  if (directFiles.length > 0) {
    return { files: directFiles, error: '' };
  }

  // 2. Fallback via DataTransferItemList
  const itemFiles = [];
  for (const item of Array.from(dt.items || [])) {
    if (item.kind === 'file') {
      const f = item.getAsFile?.();
      if (isImageFile(f)) itemFiles.push(f);
    }
  }
  if (itemFiles.length > 0) {
    return { files: itemFiles, error: '' };
  }

  // 3. Website / Discord / WhatsApp / Canva dragged image URLs or data URIs (with Zero-CORS local Rust proxy fallback)
  const urls = extractImageUrlsFromTransfer(dt);
  if (urls.length === 0) {
    return { files: [], error: 'Tiada fail gambar dikesan. Pastikan anda seret imej PNG/JPG/WebP.' };
  }

  const fetchedFiles = [];
  let blockedCount = 0;
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    try {
      const blob = await fetchImageUrlViaBrowserOrLocalProxy(url);
      if (!blob.type.startsWith('image/') && !url.startsWith('data:image/')) {
        continue;
      }
      const mime = blob.type || 'image/png';
      const file = new File([blob], `dropped-logo-${Date.now()}-${i + 1}.${guessExt(mime)}`, { type: mime });
      fetchedFiles.push(file);
    } catch {
      blockedCount += 1;
    }
  }

  if (fetchedFiles.length === 0 && blockedCount > 0) {
    return {
      files: [],
      error: 'Laman web menyekat muat turun terus (CORS). Klik kanan gambar → Copy Image → klik baris & tekan Ctrl+V.',
    };
  }
  return { files: fetchedFiles, error: '' };
}
