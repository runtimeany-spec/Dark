import QRCode from 'qrcode';
import { REGEX_HTTPS_URL, REGEX_SAFE_IMAGE_DATA_URL } from './constants';

export async function generateBtcQrDataUrl(btcAddress: string): Promise<string> {
  const payload = `bitcoin:${btcAddress.trim()}`;
  return QRCode.toDataURL(payload, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#F5F3EE',
    },
  });
}

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  fileSize: number;
}

const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function loadQrImagePreservingOriginal(
  file: File,
  maxDataUrlLength: number
): Promise<CompressedImageResult> {
  if (!ALLOWED_MIMES.has(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP QR images are accepted.');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected QR image file.'));
    reader.readAsDataURL(file);
  });

  if (rawUrl.length <= maxDataUrlLength && REGEX_SAFE_IMAGE_DATA_URL.test(rawUrl)) {
    return {
      dataUrl: rawUrl,
      mimeType: file.type as 'image/png' | 'image/jpeg' | 'image/webp',
      fileSize: rawUrl.length,
    };
  }

  return compressImageFile(file, 640, maxDataUrlLength);
}

export async function compressImageFile(
  file: File,
  maxDimension: number,
  maxDataUrlLength: number
): Promise<CompressedImageResult> {
  if (!ALLOWED_MIMES.has(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP images are accepted.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image file must be under 10 MB before compression.');
  }

  const bitmapUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    element.src = bitmapUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process image in this browser.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // Try progressive JPEG/WebP compression until comfortably under Firestore cap
  const attempts: Array<{ mime: 'image/webp' | 'image/jpeg' | 'image/png'; quality: number }> =
    file.type === 'image/png' && bitmapUrl.length <= maxDataUrlLength
      ? [{ mime: 'image/png', quality: 1 }]
      : [
          { mime: 'image/webp', quality: 0.86 },
          { mime: 'image/jpeg', quality: 0.82 },
          { mime: 'image/jpeg', quality: 0.68 },
          { mime: 'image/jpeg', quality: 0.52 },
          { mime: 'image/jpeg', quality: 0.38 },
        ];

  for (const attempt of attempts) {
    const candidate = canvas.toDataURL(attempt.mime, attempt.quality);
    if (candidate.length <= maxDataUrlLength && REGEX_SAFE_IMAGE_DATA_URL.test(candidate)) {
      return {
        dataUrl: candidate,
        mimeType: attempt.mime,
        fileSize: candidate.length,
      };
    }
  }

  // Final pass with smaller dimensions
  const fallbackCanvas = document.createElement('canvas');
  const ratio = Math.min(1, 760 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  fallbackCanvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
  fallbackCanvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
  const fCtx = fallbackCanvas.getContext('2d');
  if (!fCtx) throw new Error('Unable to resize image.');
  fCtx.fillStyle = '#FFFFFF';
  fCtx.fillRect(0, 0, fallbackCanvas.width, fallbackCanvas.height);
  fCtx.drawImage(img, 0, 0, fallbackCanvas.width, fallbackCanvas.height);
  const finalUrl = fallbackCanvas.toDataURL('image/jpeg', 0.58);

  if (finalUrl.length > maxDataUrlLength || !REGEX_SAFE_IMAGE_DATA_URL.test(finalUrl)) {
    throw new Error('Image is still too large after compression. Please upload a smaller screenshot.');
  }

  return {
    dataUrl: finalUrl,
    mimeType: 'image/jpeg',
    fileSize: finalUrl.length,
  };
}

export async function computeUrlSha256(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Unable to read artwork bytes.');
  const buffer = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function downloadAssetBlob(url: string, fileName: string): Promise<void> {
  const isSameOriginAsset = url.startsWith('/src/') || url.startsWith('/assets/') || url.startsWith('data:image/');
  if (!isSameOriginAsset && !REGEX_HTTPS_URL.test(url)) {
    throw new Error('Download URL is invalid or insecure.');
  }

  if (isSameOriginAsset) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Master artwork could not be retrieved.');
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return;
  }

  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export interface CertificateOptions {
  title: string;
  edition: string;
  buyerName: string;
  buyerEmail: string;
  txId: string;
  sha256: string;
  statement: string;
  issuedDate: string;
}

export async function downloadProvenanceCertificate(opts: CertificateOptions): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = 1600;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Certificate rendering is unavailable.');

  // Obsidian background
  ctx.fillStyle = '#030303';
  ctx.fillRect(0, 0, width, height);

  // Subtle top radial gold halo
  const glow = ctx.createRadialGradient(width / 2, 160, 10, width / 2, 160, 620);
  glow.addColorStop(0, 'rgba(212, 175, 55, 0.14)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Double gold hairline border
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, width - 96, height - 96);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(64, 64, width - 128, height - 128);

  // Corner diamonds
  const corners = [
    [48, 48],
    [width - 48, 48],
    [48, height - 48],
    [width - 48, height - 48],
  ];
  ctx.fillStyle = '#D4AF37';
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 6, cy);
    ctx.lineTo(cx, cy + 6);
    ctx.lineTo(cx - 6, cy);
    ctx.closePath();
    ctx.fill();
  }

  ctx.textAlign = 'center';

  // Brand mark
  ctx.fillStyle = '#D4AF37';
  ctx.font = '600 32px Cinzel, Georgia, serif';
  ctx.fillText('D A R K', width / 2, 150);

  ctx.fillStyle = '#857E70';
  ctx.font = '400 18px Manrope, sans-serif';
  ctx.fillText('CERTIFICATE OF SOVEREIGN OWNERSHIP', width / 2, 194);

  // Divider
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 140, 226);
  ctx.lineTo(width / 2 + 140, 226);
  ctx.stroke();

  // Artwork title
  ctx.fillStyle = '#F5F3EE';
  ctx.font = '600 68px Cinzel, Georgia, serif';
  ctx.fillText(opts.title, width / 2, 326);

  ctx.fillStyle = '#D4AF37';
  ctx.font = '400 22px Cinzel, Georgia, serif';
  ctx.fillText(`${opts.edition}  ·  ACCESSION DRK-1999-001`, width / 2, 376);

  // Statement wrapped
  ctx.fillStyle = '#B8AF9E';
  ctx.font = '400 22px Manrope, sans-serif';
  const words = opts.statement.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > 1120) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  lines.slice(0, 4).forEach((line, idx) => {
    ctx.fillText(line, width / 2, 464 + idx * 36);
  });

  // Ledger block
  const ledgerTop = 640;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.18)';
  ctx.beginPath();
  ctx.moveTo(180, ledgerTop);
  ctx.lineTo(width - 180, ledgerTop);
  ctx.stroke();

  const rows: Array<[string, string]> = [
    ['VERIFIED OWNER', `${opts.buyerName} (${opts.buyerEmail})`],
    ['SETTLEMENT VALUATION', '$10,000,000 USD — BITCOIN ON-CHAIN'],
    ['BITCOIN TRANSACTION ID', opts.txId],
    ['ARCHIVAL SHA-256', opts.sha256 || 'Verified via DARK Master Vault'],
    ['VERIFICATION DATE', opts.issuedDate],
  ];

  ctx.textAlign = 'left';
  rows.forEach(([label, value], i) => {
    const y = ledgerTop + 52 + i * 56;
    ctx.fillStyle = '#857E70';
    ctx.font = '500 15px Manrope, sans-serif';
    ctx.fillText(label, 200, y);
    ctx.fillStyle = i === 2 || i === 3 ? '#D4AF37' : '#F5F3EE';
    ctx.font = i === 2 || i === 3 ? '400 16px "IBM Plex Mono", monospace' : '500 20px Manrope, sans-serif';
    ctx.fillText(value.slice(0, 74), 480, y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.moveTo(200, y + 18);
    ctx.lineTo(width - 200, y + 18);
    ctx.stroke();
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#857E70';
  ctx.font = '400 16px Cinzel, Georgia, serif';
  ctx.fillText('DARK © 1999  ·  OWN THE EXTRAORDINARY', width / 2, 984);

  const dataUrl = canvas.toDataURL('image/png');
  await downloadAssetBlob(dataUrl, 'DARK_THE_DARK_KING_CERTIFICATE.png');
}
