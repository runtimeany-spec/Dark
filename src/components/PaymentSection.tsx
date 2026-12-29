import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Image as ImageIcon,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ARTWORK_IMAGE_PATH,
  ARTWORK_TITLE,
  DEFAULT_MASTER_VAULT,
  LIMITS,
  QR_IMAGE_FILENAME,
  REGEX_TXID,
  formatUsd,
} from '../lib/constants';
import {
  OperationType,
  db,
  handleFirestoreError,
  isPermissionError,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import {
  compressImageFile,
  computeUrlSha256,
  downloadAssetBlob,
  downloadProvenanceCertificate,
  type CompressedImageResult,
} from '../lib/media';
import type { MasterVault, PaymentSubmission, ProofImage, PublicConfig } from '../lib/types';

interface PaymentSectionProps {
  config: PublicConfig;
  user: User | null;
  authReady: boolean;
  isExpanded: boolean;
  onExpand: () => void;
}

export function PaymentSection({
  config,
  user,
  authReady,
  isExpanded,
  onExpand,
}: PaymentSectionProps) {
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedTx, setCopiedTx] = useState<string | null>(null);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [qrDownloadError, setQrDownloadError] = useState('');

  // Submission state
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);

  // Form fields
  const [txId, setTxId] = useState('');
  const [btcAmount, setBtcAmount] = useState('');
  const [senderWallet, setSenderWallet] = useState('');
  const [notes, setNotes] = useState('');
  const [screenshot, setScreenshot] = useState<CompressedImageResult | null>(null);
  const [screenshotName, setScreenshotName] = useState('');
  const [screenshotBusy, setScreenshotBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Protected download state
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [certBusy, setCertBusy] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofLoading, setProofLoading] = useState(false);

  const uid = user?.uid ?? null;
  const activeQrUrl = config.customQrDataUrl?.trim() || '';

  const handleDownloadQr = async () => {
    if (!activeQrUrl) return;
    setQrDownloadError('');
    try {
      await downloadAssetBlob(activeQrUrl, QR_IMAGE_FILENAME);
    } catch {
      setQrDownloadError('Could not download the QR image.');
    }
  };

  // Real-time listener for the signed-in buyer's own submissions (strictly scoped by buyerUid)
  useEffect(() => {
    if (!authReady || !uid || !user?.emailVerified) {
      setSubmissions([]);
      return;
    }
    setSubmissionsLoading(true);
    const colPath = 'submissions';
    const q = query(collection(db, colPath), where('buyerUid', '==', uid), limit(20));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as PaymentSubmission);
        list.sort((a, b) => {
          const at = a.createdAt?.toMillis?.() ?? 0;
          const bt = b.createdAt?.toMillis?.() ?? 0;
          return bt - at;
        });
        setSubmissions(list);
        setSubmissionsLoading(false);
      },
      (error) => {
        setSubmissionsLoading(false);
        if (isPermissionError(error)) {
          handleFirestoreError(error, OperationType.LIST, colPath);
        }
      }
    );
    return unsubscribe;
  }, [authReady, uid, user?.emailVerified]);

  const latestSubmission = submissions[0] ?? null;

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(config.btcAddress);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    } catch {
      setCopiedAddress(false);
    }
  };

  const handleCopyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTx(key);
      setTimeout(() => setCopiedTx(null), 1800);
    } catch {
      setCopiedTx(null);
    }
  };

  const handleSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in could not be completed. Please try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setFormError('');
    const file = e.target.files?.[0];
    if (!file) return;
    setScreenshotBusy(true);
    try {
      const compressed = await compressImageFile(file, 1200, LIMITS.proofDataUrlMax);
      setScreenshot(compressed);
      setScreenshotName(file.name);
    } catch (err) {
      setScreenshot(null);
      setScreenshotName('');
      setFormError(err instanceof Error ? err.message : 'Unable to process screenshot.');
    } finally {
      setScreenshotBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitProof = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitSuccess(false);

    if (!user || !user.email || !user.emailVerified) {
      setFormError('Please sign in with a verified Google account before submitting payment proof.');
      return;
    }

    const cleanTxId = txId.trim().toLowerCase();
    if (!REGEX_TXID.test(cleanTxId)) {
      setFormError('Enter a valid 64-character hexadecimal Bitcoin Transaction ID (TXID).');
      return;
    }

    const cleanAmount = btcAmount.trim();
    if (cleanAmount.length > LIMITS.btcAmountMax) {
      setFormError(`BTC amount must be ${LIMITS.btcAmountMax} characters or fewer.`);
      return;
    }

    const cleanSender = senderWallet.trim();
    if (cleanSender.length > LIMITS.senderWalletMax) {
      setFormError(`Sender wallet must be ${LIMITS.senderWalletMax} characters or fewer.`);
      return;
    }

    const cleanNotes = notes.trim();
    if (cleanNotes.length > LIMITS.notesMax) {
      setFormError(`Notes must be ${LIMITS.notesMax} characters or fewer.`);
      return;
    }

    const buyerName = (user.displayName || user.email.split('@')[0] || 'Collector').slice(
      0,
      LIMITS.buyerNameMax
    );

    const submissionId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const subRef = doc(db, 'submissions', submissionId);

    setSubmitting(true);
    try {
      const batch = writeBatch(db);
      const payload = {
        id: submissionId,
        buyerUid: user.uid,
        buyerName,
        buyerEmail: user.email,
        txId: cleanTxId,
        btcAmount: cleanAmount,
        senderWallet: cleanSender,
        notes: cleanNotes,
        status: 'under_review' as const,
        downloadGranted: false,
        adminNote: '',
        hasScreenshot: Boolean(screenshot),
        screenshotMime: screenshot ? screenshot.mimeType : ('' as const),
        screenshotSize: screenshot ? screenshot.fileSize : 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(subRef, payload);

      if (screenshot) {
        const proofRef = doc(db, 'submissions', submissionId, 'proof', 'image');
        const proofPayload: Omit<ProofImage, 'createdAt'> & { createdAt: ReturnType<typeof serverTimestamp> } = {
          buyerUid: user.uid,
          dataUrl: screenshot.dataUrl,
          mimeType: screenshot.mimeType,
          fileSize: screenshot.fileSize,
          createdAt: serverTimestamp(),
        };
        batch.set(proofRef, proofPayload);
      }

      await batch.commit();

      setTxId('');
      setBtcAmount('');
      setSenderWallet('');
      setNotes('');
      setScreenshot(null);
      setScreenshotName('');
      setShowNewForm(false);
      setSubmitSuccess(true);
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.CREATE, `submissions/${submissionId}`);
      }
      setFormError('Payment proof could not be submitted. Please check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewOwnScreenshot = async (submissionId: string) => {
    setProofLoading(true);
    setDownloadError('');
    const proofPath = `submissions/${submissionId}/proof/image`;
    try {
      const snap = await getDoc(doc(db, 'submissions', submissionId, 'proof', 'image'));
      if (snap.exists()) {
        const data = snap.data() as ProofImage;
        setProofPreviewUrl(data.dataUrl);
      }
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.GET, proofPath);
      }
      setDownloadError('Unable to load uploaded screenshot.');
    } finally {
      setProofLoading(false);
    }
  };

  const fetchVerifiedVault = async (): Promise<MasterVault> => {
    const snap = await getDoc(doc(db, 'vault', 'master'));
    if (!snap.exists()) {
      return DEFAULT_MASTER_VAULT;
    }
    return snap.data() as MasterVault;
  };

  const handleDownloadMaster = async () => {
    setDownloadError('');
    setDownloadBusy(true);
    try {
      // Security rule strictly enforces entitlements/{uid}.granted == true && config/public.downloadsEnabled == true
      const vault = await fetchVerifiedVault();
      const targetUrl = vault.externalDownloadUrl?.trim() || ARTWORK_IMAGE_PATH;
      await downloadAssetBlob(targetUrl, vault.fileName || DEFAULT_MASTER_VAULT.fileName);
    } catch (error) {
      if (isPermissionError(error)) {
        setDownloadError(
          'Download access is currently locked by the administrator. Only verified, approved buyers may download the master file.'
        );
      } else {
        setDownloadError(error instanceof Error ? error.message : 'Unable to download artwork.');
      }
    } finally {
      setDownloadBusy(false);
    }
  };

  const handleDownloadCertificate = async (submission: PaymentSubmission) => {
    setDownloadError('');
    setCertBusy(true);
    try {
      const vault = await fetchVerifiedVault();
      let sha256 = vault.sha256?.trim() || '';
      if (!sha256) {
        try {
          sha256 = await computeUrlSha256(ARTWORK_IMAGE_PATH);
        } catch {
          sha256 = 'Recorded in DARK Master Vault';
        }
      }
      const issuedDate = submission.updatedAt?.toDate
        ? submission.updatedAt.toDate().toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      await downloadProvenanceCertificate({
        title: vault.title || ARTWORK_TITLE,
        edition: vault.edition || DEFAULT_MASTER_VAULT.edition,
        buyerName: submission.buyerName,
        buyerEmail: submission.buyerEmail,
        txId: submission.txId,
        sha256,
        statement: vault.certificateStatement || DEFAULT_MASTER_VAULT.certificateStatement,
        issuedDate,
      });
    } catch (error) {
      if (isPermissionError(error)) {
        setDownloadError(
          'Certificate generation requires active verified download access from the administrator.'
        );
      } else {
        setDownloadError(error instanceof Error ? error.message : 'Unable to generate certificate.');
      }
    } finally {
      setCertBusy(false);
    }
  };

  const renderStatusPanel = (submission: PaymentSubmission) => {
    const canDownload =
      submission.status === 'approved' &&
      submission.downloadGranted &&
      config.downloadsEnabled;

    const statusIcon =
      submission.status === 'approved' ? (
        <CheckCircle2 className="w-5 h-5 text-[#C9E2D0] shrink-0" />
      ) : submission.status === 'rejected' ? (
        <XCircle className="w-5 h-5 text-[#E89A9A] shrink-0" />
      ) : (
        <Clock className="w-5 h-5 text-[#D4AF37] shrink-0" />
      );

    const statusHeadline =
      submission.status === 'approved'
        ? 'Payment Verified'
        : submission.status === 'rejected'
          ? 'Payment Rejected'
          : 'Payment Under Review';

    const statusSub =
      submission.status === 'approved'
        ? canDownload
          ? 'Your Bitcoin transaction has been manually confirmed on-chain by DARK. Your original master artwork and provenance certificate are unlocked.'
          : !config.downloadsEnabled
            ? 'Your transaction is verified, but global artwork downloads are currently paused by the administrator.'
            : 'Your transaction is verified. Original artwork download release is awaiting administrator activation.'
        : submission.status === 'rejected'
          ? 'The administrator could not confirm this transaction on the Bitcoin blockchain. Review the note below or submit corrected proof.'
          : 'Your transaction ID and payment details have been transmitted to the DARK administrator for manual Bitcoin blockchain verification. Screenshots never trigger automatic approval.';

    return (
      <div className="border gold-hairline bg-[#080808] p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            {statusIcon}
            <div>
              <h3 className="font-display text-lg sm:text-xl text-[#F5F3EE] tracking-[0.06em]">
                {statusHeadline}
              </h3>
              <p className="text-xs text-[#857E70] mt-0.5 font-mono">
                Ref · {submission.id}
              </p>
            </div>
          </div>

          {submission.createdAt?.toDate && (
            <p className="text-xs text-[#857E70] tabular-nums whitespace-nowrap">
              Submitted {submission.createdAt.toDate().toLocaleString()}
            </p>
          )}
        </div>

        <p className="text-sm text-[#B8AF9E] leading-relaxed mt-6">{statusSub}</p>

        <dl className="mt-6 grid grid-cols-1 gap-4 text-sm border-t border-white/10 pt-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/5">
            <dt className="text-xs tracking-[0.1em] uppercase text-[#857E70]">Transaction ID</dt>
            <dd className="flex items-center gap-2 font-mono text-xs text-[#F5F3EE] break-all">
              <span>{submission.txId}</span>
              <button
                type="button"
                onClick={() => handleCopyText(submission.txId, submission.id)}
                aria-label="Copy transaction ID"
                className="p-1.5 text-[#B8AF9E] hover:text-[#D4AF37] shrink-0 cursor-pointer"
              >
                {copiedTx === submission.id ? (
                  <Check className="w-3.5 h-3.5 text-[#D4AF37]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </dd>
          </div>

          {submission.btcAmount && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-3 border-b border-white/5">
              <dt className="text-xs tracking-[0.1em] uppercase text-[#857E70]">Reported Amount</dt>
              <dd className="font-mono text-xs text-[#F5F3EE] tabular-nums">{submission.btcAmount} BTC</dd>
            </div>
          )}

          {submission.hasScreenshot && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/5">
              <dt className="text-xs tracking-[0.1em] uppercase text-[#857E70]">Payment Receipt</dt>
              <dd>
                <button
                  type="button"
                  onClick={() => handleViewOwnScreenshot(submission.id)}
                  disabled={proofLoading}
                  className="inline-flex items-center gap-2 text-xs text-[#D4AF37] hover:text-[#E9CB63] transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{proofLoading ? 'Loading…' : 'View uploaded screenshot'}</span>
                </button>
              </dd>
            </div>
          )}

          {submission.adminNote && (
            <div className="flex flex-col gap-1 pt-1">
              <dt className="text-xs tracking-[0.1em] uppercase text-[#857E70]">Administrator Note</dt>
              <dd className="text-sm text-[#F5F3EE] leading-relaxed">{submission.adminNote}</dd>
            </div>
          )}
        </dl>

        {downloadError && (
          <div className="mt-6 flex items-start gap-2.5 text-sm text-[#E89A9A] border border-[#E89A9A]/30 bg-[#E89A9A]/5 p-4">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{downloadError}</span>
          </div>
        )}

        {/* Protected Download Actions — strictly visible & enabled only when verified */}
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          {canDownload ? (
            <>
              <button
                type="button"
                onClick={handleDownloadMaster}
                disabled={downloadBusy}
                className="flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{downloadBusy ? 'Preparing Master…' : 'Download Original Artwork'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCertificate(submission)}
                disabled={certBusy}
                className="flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-4 border gold-hairline text-[#F5F3EE] text-xs font-semibold tracking-[0.14em] uppercase hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>{certBusy ? 'Generating…' : 'Download Certificate'}</span>
              </button>
            </>
          ) : (
            <div className="w-full flex items-center gap-3 px-5 py-4 border border-white/10 bg-black text-xs text-[#857E70]">
              <Lock className="w-4 h-4 shrink-0 text-[#857E70]" />
              <span>Original artwork download remains locked until manual blockchain verification is approved.</span>
            </div>
          )}
        </div>

        {(submission.status === 'rejected' || showNewForm) && (
          <div className="mt-6 pt-5 border-t border-white/10 flex justify-end">
            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="text-xs tracking-[0.12em] uppercase text-[#D4AF37] hover:text-[#E9CB63] transition-colors cursor-pointer"
            >
              {showNewForm ? 'Cancel new submission' : 'Submit another transaction proof'}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      id="acquisition"
      className="relative py-20 sm:py-28 px-5 sm:px-8 border-t gold-hairline-subtle bg-black"
    >
      <div className="max-w-5xl mx-auto">
        <div className="max-w-2xl">
          <p className="text-xs tracking-[0.18em] uppercase text-[#D4AF37] mb-3">
            Manual Bitcoin Settlement
          </p>
          <h2 className="font-display text-3xl sm:text-4xl text-[#F5F3EE] tracking-[0.04em] text-balance">
            Private Acquisition Desk
          </h2>
          <p className="mt-4 text-sm sm:text-base text-[#B8AF9E] leading-relaxed">
            Every transfer is verified manually on the Bitcoin blockchain by DARK before the
            original archival master of {ARTWORK_TITLE} is released. Valuation:{' '}
            <span className="text-[#F5F3EE] font-medium tabular-nums">
              {formatUsd(config.priceUsd)} USD
            </span>
            .
          </p>
        </div>

        {!isExpanded ? (
          <div className="mt-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border gold-hairline bg-[#070707] p-8">
            <div>
              <p className="font-display text-lg text-[#F5F3EE] tracking-[0.06em]">
                Ready to initiate acquisition?
              </p>
              <p className="mt-1.5 text-sm text-[#B8AF9E]">
                Reveal the Bitcoin wallet address, scannable QR code, and payment proof submission form.
              </p>
            </div>
            <button
              type="button"
              onClick={onExpand}
              className="px-8 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Buy with Bitcoin
            </button>
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left Column: QR Code, Wallet Address & Instructions */}
            <div className="lg:col-span-5 border gold-hairline bg-[#070707] p-6 sm:p-8">
              <div className="flex items-center justify-between gap-2 pb-5 border-b border-white/10">
                <h3 className="font-display text-base tracking-[0.12em] uppercase text-[#F5F3EE]">
                  Bitcoin Payment Details
                </h3>
                <span className="font-mono text-xs text-[#D4AF37] tabular-nums">
                  {formatUsd(config.priceUsd)}
                </span>
              </div>

              {/* Official Uploaded QR Code Container (no generated/fake QR) */}
              <div className="mt-7 flex flex-col items-center">
                {activeQrUrl ? (
                  <>
                    <div className="p-3 bg-[#F5F3EE] border gold-hairline w-[236px] h-[236px] flex items-center justify-center">
                      <img
                        src={activeQrUrl}
                        alt="Official DARK Bitcoin mainnet payment QR code"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <p className="mt-3 text-xs text-[#B8AF9E] text-center">
                      Official Bitcoin mainnet payment QR · {QR_IMAGE_FILENAME}
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      className="mt-4 w-full max-w-[236px] inline-flex items-center justify-center gap-2 px-4 py-3 border border-white/20 text-[#F5F3EE] text-xs font-semibold tracking-[0.14em] uppercase hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download QR</span>
                    </button>
                  </>
                ) : (
                  <div className="w-full max-w-[260px] p-6 border border-dashed border-[#D4AF37]/40 bg-black text-center flex flex-col items-center gap-3">
                    <ImageIcon className="w-6 h-6 text-[#D4AF37]" />
                    <p className="font-display text-xs tracking-[0.14em] uppercase text-[#F5F3EE]">
                      {QR_IMAGE_FILENAME} Awaiting Upload
                    </p>
                    <p className="text-[11px] text-[#857E70] leading-relaxed">
                      No generated or placeholder QR is shown. Upload your real{' '}
                      <span className="font-mono text-[#B8AF9E]">{QR_IMAGE_FILENAME}</span> in{' '}
                      <span className="text-[#F5F3EE]">Admin → Wallet &amp; QR Settings</span> to
                      display it here.
                    </p>
                    <button
                      type="button"
                      disabled
                      className="mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-white/10 text-[#857E70] text-[11px] font-semibold tracking-[0.12em] uppercase cursor-not-allowed"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download QR</span>
                    </button>
                  </div>
                )}
                {qrDownloadError && (
                  <p className="mt-2 text-[11px] text-[#E89A9A]">{qrDownloadError}</p>
                )}
              </div>

              {/* Placeholder notice only when admin explicitly flags address as placeholder */}
              {config.isPlaceholderAddress && (
                <div className="mt-6 flex items-start gap-2.5 border border-[#D4AF37]/35 bg-[#D4AF37]/8 p-3.5 text-xs text-[#E9CB63] leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D4AF37]" />
                  <span>
                    Placeholder address flag is active in Admin settings. Verify your receiving
                    address before accepting live settlement.
                  </span>
                </div>
              )}

              {/* Wallet Address + Copy */}
              <div className="mt-6">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="block text-xs tracking-[0.12em] uppercase text-[#857E70]">
                    Bitcoin Wallet Address
                  </label>
                  <span className="text-[11px] tracking-[0.1em] uppercase text-[#D4AF37]">
                    Mainnet Only
                  </span>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="p-3.5 bg-black border border-white/15 font-mono text-xs text-[#F5F3EE] break-all leading-relaxed select-all">
                    {config.btcAddress}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 border gold-hairline text-[#D4AF37] text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer"
                  >
                    {copiedAddress ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Address Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Address</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Settlement Guidance & Instructions */}
              <div className="mt-7 pt-6 border-t border-white/10">
                <p className="text-xs tracking-[0.12em] uppercase text-[#857E70] mb-2.5">
                  Payment Instructions
                </p>
                {config.priceBtcNote && (
                  <p className="text-sm text-[#F5F3EE] mb-3 leading-relaxed">
                    {config.priceBtcNote}
                  </p>
                )}
                <p className="text-xs text-[#B8AF9E] leading-relaxed whitespace-pre-line">
                  {config.instructions}
                </p>
              </div>
            </div>

            {/* Right Column: Sign-In Gate / Submission Form / Review Status */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              {!authReady ? (
                <div className="border gold-hairline bg-[#080808] p-10 text-center text-sm text-[#857E70]">
                  Preparing secure session…
                </div>
              ) : !user ? (
                <div className="border gold-hairline bg-[#080808] p-8 sm:p-10">
                  <div className="flex items-center gap-3 mb-4">
                    <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
                    <h3 className="font-display text-xl text-[#F5F3EE] tracking-[0.06em]">
                      Verify Identity to Submit Proof
                    </h3>
                  </div>
                  <p className="text-sm text-[#B8AF9E] leading-relaxed mb-7">
                    Sign in with Google so your transaction proof, verification status, and
                    protected download entitlement remain strictly private to your account.
                  </p>
                  {authError && (
                    <p className="mb-4 text-xs text-[#E89A9A]">{authError}</p>
                  )}
                  <button
                    type="button"
                    onClick={handleSignIn}
                    disabled={authBusy}
                    className="w-full sm:w-auto px-8 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {authBusy ? 'Signing in…' : 'Continue with Google'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Signed-in account line */}
                  <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-[#080808] border border-white/10 text-xs">
                    <div className="min-w-0 truncate text-[#B8AF9E]">
                      Collector:{' '}
                      <span className="text-[#F5F3EE] font-medium">
                        {user.displayName || user.email}
                      </span>
                      <span className="text-[#857E70] ml-2">({user.email})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => signOutUser()}
                      className="inline-flex items-center gap-1.5 text-[#B8AF9E] hover:text-[#D4AF37] transition-colors shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>

                  {submitSuccess && (
                    <div className="flex items-start gap-3 p-4 border border-[#D4AF37]/40 bg-[#D4AF37]/8 text-sm text-[#F5F3EE]">
                      <Clock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                      <span>
                        Payment proof received. Status is now <strong>Payment Under Review</strong>{' '}
                        pending manual blockchain verification.
                      </span>
                    </div>
                  )}

                  {submissionsLoading ? (
                    <div className="border gold-hairline bg-[#080808] p-10 text-center text-sm text-[#857E70]">
                      Checking verification status…
                    </div>
                  ) : (
                    <>
                      {latestSubmission && renderStatusPanel(latestSubmission)}

                      {(!latestSubmission || showNewForm) && (
                        <form
                          onSubmit={handleSubmitProof}
                          className="border gold-hairline bg-[#080808] p-6 sm:p-8 flex flex-col gap-5"
                          noValidate
                        >
                          <div className="pb-4 border-b border-white/10">
                            <h3 className="font-display text-lg text-[#F5F3EE] tracking-[0.06em]">
                              Submit Payment Proof
                            </h3>
                            <p className="mt-1 text-xs text-[#857E70]">
                              All fields are transmitted privately to the DARK administrator for manual
                              on-chain review.
                            </p>
                          </div>

                          <div>
                            <label
                              htmlFor="txid-input"
                              className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
                            >
                              Bitcoin Transaction ID (TXID) *
                            </label>
                            <input
                              id="txid-input"
                              type="text"
                              required
                              maxLength={64}
                              value={txId}
                              onChange={(e) => setTxId(e.target.value)}
                              placeholder="64-character hexadecimal transaction hash"
                              className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs placeholder:text-[#857E70]/70 focus:border-[#D4AF37] focus:outline-none"
                            />
                            <p className="mt-1.5 text-[11px] text-[#857E70] font-mono tabular-nums">
                              {txId.trim().length} / 64 hex characters
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label
                                htmlFor="btc-amount-input"
                                className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
                              >
                                Amount Sent (BTC)
                              </label>
                              <input
                                id="btc-amount-input"
                                type="text"
                                maxLength={LIMITS.btcAmountMax}
                                value={btcAmount}
                                onChange={(e) => setBtcAmount(e.target.value)}
                                placeholder="e.g. 100.00000000"
                                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs placeholder:text-[#857E70]/70 focus:border-[#D4AF37] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="sender-wallet-input"
                                className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
                              >
                                Sending Wallet (Optional)
                              </label>
                              <input
                                id="sender-wallet-input"
                                type="text"
                                maxLength={LIMITS.senderWalletMax}
                                value={senderWallet}
                                onChange={(e) => setSenderWallet(e.target.value)}
                                placeholder="bc1q... / 1... / 3..."
                                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs placeholder:text-[#857E70]/70 focus:border-[#D4AF37] focus:outline-none"
                              />
                            </div>
                          </div>

                          {/* Upload Payment Screenshot */}
                          <div>
                            <label className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2">
                              Upload Payment Screenshot (Optional)
                            </label>
                            <input
                              ref={fileInputRef}
                              id="proof-screenshot-input"
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleFileChange}
                              className="sr-only"
                            />
                            {screenshot ? (
                              <div className="flex items-center justify-between gap-4 p-3 border gold-hairline bg-black">
                                <div className="flex items-center gap-3 min-w-0">
                                  <img
                                    src={screenshot.dataUrl}
                                    alt="Payment screenshot preview"
                                    className="w-14 h-14 object-cover border border-white/10 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs text-[#F5F3EE] truncate">
                                      {screenshotName || 'payment-proof'}
                                    </p>
                                    <p className="text-[11px] text-[#857E70] font-mono tabular-nums">
                                      {screenshot.mimeType.replace('image/', '').toUpperCase()} ·{' '}
                                      {Math.round((screenshot.fileSize * 0.75) / 1024)} KB optimized
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setScreenshot(null);
                                    setScreenshotName('');
                                  }}
                                  aria-label="Remove uploaded screenshot"
                                  className="p-2 text-[#B8AF9E] hover:text-[#E89A9A] transition-colors cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <label
                                htmlFor="proof-screenshot-input"
                                className="flex flex-col items-center justify-center gap-2 py-7 px-4 border border-dashed border-white/25 hover:border-[#D4AF37] bg-black transition-colors cursor-pointer text-center"
                              >
                                <Upload className="w-5 h-5 text-[#D4AF37]" />
                                <span className="text-xs text-[#F5F3EE]">
                                  {screenshotBusy
                                    ? 'Optimizing image…'
                                    : 'Select wallet confirmation screenshot'}
                                </span>
                                <span className="text-[11px] text-[#857E70]">
                                  PNG, JPEG, or WebP · Compressed automatically for secure storage
                                </span>
                              </label>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="buyer-notes-input"
                              className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
                            >
                              Notes (Optional)
                            </label>
                            <textarea
                              id="buyer-notes-input"
                              rows={2}
                              maxLength={LIMITS.notesMax}
                              value={notes}
                              onChange={(e) => setNotes(e.target.value)}
                              placeholder="Optional reference message for the DARK administrator"
                              className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs placeholder:text-[#857E70]/70 focus:border-[#D4AF37] focus:outline-none resize-none"
                            />
                          </div>

                          {formError && (
                            <div className="flex items-start gap-2.5 text-xs text-[#E89A9A] border border-[#E89A9A]/30 bg-[#E89A9A]/5 p-3.5">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{formError}</span>
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={submitting || screenshotBusy}
                            className="w-full py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            {submitting ? 'Submitting Proof…' : 'Submit Payment Proof'}
                          </button>

                          <p className="text-[11px] text-[#857E70] text-center leading-relaxed">
                            Submissions are never auto-approved. Every payment undergoes manual
                            Bitcoin blockchain verification before download access is granted.
                          </p>
                        </form>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Buyer Screenshot Lightbox */}
      {proofPreviewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded payment screenshot"
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-6"
          onClick={() => setProofPreviewUrl(null)}
        >
          <div className="max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs tracking-[0.14em] uppercase text-[#B8AF9E]">
                Uploaded Payment Screenshot
              </span>
              <button
                type="button"
                onClick={() => setProofPreviewUrl(null)}
                className="px-3 py-1.5 border gold-hairline text-xs text-[#F5F3EE] hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
            <img
              src={proofPreviewUrl}
              alt="Uploaded Bitcoin payment confirmation screenshot"
              className="w-full max-h-[80vh] object-contain border gold-hairline bg-black"
            />
          </div>
        </div>
      )}
    </section>
  );
}
