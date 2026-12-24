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
  return Array.from(new Set(urls));
}

export async function extractImagesFromDropEvent(dataTransfer) {
  const dt = dataTransfer;
  if (!dt) return { files: [], error: '' };

  // 1. Direct File objects (PC folders, Discord/WhatsApp Desktop, saved screenshots)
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

  // 3. Website / Discord Web / WhatsApp Web dragged image URLs or data URIs
  const urls = extractImageUrlsFromTransfer(dt);
  if (urls.length === 0) {
    return { files: [], error: 'Tiada fail gambar dikesan. Pastikan anda seret imej PNG/JPG/WebP.' };
  }

  const fetchedFiles = [];
  let blockedCount = 0;
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        blockedCount += 1;
        continue;
      }
      const blob = await resp.blob();
      if (!blob.type.startsWith('image/') && !url.startsWith('data:image/')) {
        continue;
      }
      const mime = blob.type || 'image/png';
      const file = new File([blob], `dropped-ss-${Date.now()}-${i + 1}.${guessExt(mime)}`, { type: mime });
      fetchedFiles.push(file);
    } catch {
      blockedCount += 1;
    }
  }

  if (fetchedFiles.length === 0 && blockedCount > 0) {
    return {
      files: [],
      error: 'Laman web menyekat muat turun terus (CORS). Simpan atau copy imej dahulu, kemudian seret/muat naik.',
    };
  }
  return { files: fetchedFiles, error: '' };
}
