import type { MasterVault, MonetagConfig, PublicConfig } from './types';

export const ARTWORK_IMAGE_PATH = '/src/assets/images/the_dark_king_1798560304695.jpg';
export const ARTWORK_TITLE = 'THE DARK KING';
export const BRAND_NAME = 'DARK';
export const BRAND_TAGLINE = 'ONE PHOTO. ONE OWNER. ONE LEGACY.';
export const ARTWORK_LABEL = 'EXCLUSIVE DIGITAL MASTERPIECE';
export const PRIMARY_ADMIN_EMAIL = 'runtimeany@gmail.com';

// Official Bitcoin mainnet receiving address (public receiving address only — never private keys).
export const OFFICIAL_BTC_ADDRESS = 'bc1qh8j77pcl600lcw2etsxxfd2vnx2c5u24s4k74k';
export const QR_IMAGE_FILENAME = 'DARK_BTC_payment_QR.png';

// Regex constants kept verbatim in sync with firebase-blueprint.json and firestore.rules
export const REGEX_ID = /^[a-zA-Z0-9_-]{1,128}$/;
export const REGEX_TXID = /^[0-9a-fA-F]{64}$/;
export const REGEX_BTC_ADDRESS = /^(bc1[a-zA-HJ-NP-Z0-9]{25,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;
export const REGEX_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const REGEX_SAFE_IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const REGEX_HTTPS_URL = /^https:\/\/[^\s]+$/;
export const REGEX_MONETAG_PUBLISHER = /^[a-zA-Z0-9_-]{0,64}$/;
export const REGEX_MONETAG_DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/;
export const REGEX_MONETAG_ZONE = /^[0-9]{0,20}$/;

// Verified values directly from user-uploaded /public/assets/aistudio/sw__1__a3caa076.js
export const MONETAG_SW_PATH = '/assets/aistudio/sw__1__a3caa076.js';
export const MONETAG_ROOT_SW_PATH = '/sw.js';
export const MONETAG_DEFAULT_DOMAIN = '5gvci.com';
export const MONETAG_DEFAULT_SW_ZONE_ID = '12599148';
export const MONETAG_TAG_SCRIPT_SRC = 'https://quge5.com/88/tag.min.js';
export const MONETAG_TAG_ZONE_ID = '329315';

// Size bounds synchronized with firebase-blueprint.json and firestore.rules
export const LIMITS = {
  buyerNameMax: 120,
  buyerEmailMax: 160,
  btcAmountMax: 32,
  senderWalletMax: 100,
  notesMax: 500,
  adminNoteMax: 500,
  instructionsMax: 1500,
  priceBtcNoteMax: 160,
  qrDataUrlMax: 280000,
  proofDataUrlMax: 520000,
  titleMax: 120,
  editionMax: 60,
  fileNameMax: 120,
  resolutionNoteMax: 120,
  sha256Max: 64,
  externalUrlMax: 500,
  certificateStatementMax: 800,
} as const;

export const DEFAULT_PUBLIC_CONFIG: PublicConfig = {
  btcAddress: OFFICIAL_BTC_ADDRESS,
  isPlaceholderAddress: false,
  customQrDataUrl: '',
  priceUsd: 10_000_000,
  priceBtcNote: 'Bitcoin mainnet only. Send the exact BTC equivalent of $10,000,000 USD.',
  instructions:
    'Send Bitcoin using the Bitcoin mainnet network only to the exact receiving address above. Do not send wrapped BTC, Lightning invoices, or assets on any other chain. Save your 64-character Transaction ID (TXID) and an optional payment screenshot from your wallet. After you submit your proof, the DARK administrator manually checks the transaction on the Bitcoin blockchain. Artwork download access unlocks strictly after administrator approval.',
  downloadsEnabled: true,
};

export const DEFAULT_MONETAG_CONFIG: MonetagConfig = {
  enabled: true,
  siteVerified: true,
  siteApproved: true,
  publisherId: '',
  domain: MONETAG_DEFAULT_DOMAIN,
  serviceWorkerZoneId: MONETAG_DEFAULT_SW_ZONE_ID,
  serviceWorkerEnabled: true,
  headerBannerEnabled: true,
  headerBannerZoneId: '',
  footerBannerEnabled: true,
  footerBannerZoneId: '',
  desktopAdEnabled: true,
  desktopAdZoneId: '',
  mobileAdEnabled: true,
  mobileAdZoneId: '',
};

export const DEFAULT_MASTER_VAULT: MasterVault = {
  title: 'THE DARK KING',
  edition: '1 of 1 — Unique Sovereign Edition',
  fileName: 'DARK_THE_DARK_KING_1_OF_1_MASTER.jpg',
  resolutionNote: 'Archival Master Digital File + Signed Certificate of Ownership',
  sha256: '',
  externalDownloadUrl: '',
  certificateStatement:
    'This certifies that the verified holder recorded below has completed manual Bitcoin on-chain settlement with DARK for the sole, singular digital masterpiece titled THE DARK KING (Accession DRK-1999-001). One photo. One owner. One legacy.',
};

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function looksLikePrivateKeyOrSeed(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('xprv') || lower.startsWith('yprv') || lower.startsWith('zprv') || lower.startsWith('tprv')) {
    return true;
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 12) return true;
  if (/^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(trimmed)) return true;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return true;
  return false;
}
