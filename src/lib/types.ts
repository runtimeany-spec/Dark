import type { Timestamp } from 'firebase/firestore';

export type SubmissionStatus = 'under_review' | 'approved' | 'rejected';

export interface PublicConfig {
  btcAddress: string;
  isPlaceholderAddress: boolean;
  customQrDataUrl: string;
  priceUsd: number;
  priceBtcNote: string;
  instructions: string;
  downloadsEnabled: boolean;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export interface PaymentSubmission {
  id: string;
  buyerUid: string;
  buyerName: string;
  buyerEmail: string;
  txId: string;
  btcAmount: string;
  senderWallet: string;
  notes: string;
  status: SubmissionStatus;
  downloadGranted: boolean;
  adminNote: string;
  hasScreenshot: boolean;
  screenshotMime: '' | 'image/png' | 'image/jpeg' | 'image/webp';
  screenshotSize: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProofImage {
  buyerUid: string;
  dataUrl: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  fileSize: number;
  createdAt?: Timestamp;
}

export interface DownloadEntitlement {
  buyerUid: string;
  submissionId: string;
  buyerEmail: string;
  buyerName: string;
  txId: string;
  granted: boolean;
  updatedAt?: Timestamp;
  updatedBy: string;
}

export interface MasterVault {
  title: string;
  edition: string;
  fileName: string;
  resolutionNote: string;
  sha256: string;
  externalDownloadUrl: string;
  certificateStatement: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export interface AdminRecord {
  uid: string;
  email: string;
  addedAt?: Timestamp;
  addedBy: string;
}

export interface MonetagConfig {
  enabled: boolean;
  siteVerified: boolean;
  siteApproved: boolean;
  publisherId: string;
  domain: string;
  serviceWorkerZoneId: string;
  serviceWorkerEnabled: boolean;
  headerBannerEnabled: boolean;
  headerBannerZoneId: string;
  footerBannerEnabled: boolean;
  footerBannerZoneId: string;
  desktopAdEnabled: boolean;
  desktopAdZoneId: string;
  mobileAdEnabled: boolean;
  mobileAdZoneId: string;
  updatedAt?: Timestamp;
  updatedBy?: string;
}

export type MonetagSwStatus = 'idle' | 'paused' | 'registering' | 'registered' | 'unsupported' | 'error';
