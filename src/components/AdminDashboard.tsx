import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  LogOut,
  QrCode,
  Shield,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ARTWORK_IMAGE_PATH,
  DEFAULT_MASTER_VAULT,
  LIMITS,
  OFFICIAL_BTC_ADDRESS,
  PRIMARY_ADMIN_EMAIL,
  QR_IMAGE_FILENAME,
  REGEX_BTC_ADDRESS,
  REGEX_HTTPS_URL,
  REGEX_TXID,
  formatUsd,
  looksLikePrivateKeyOrSeed,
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
  computeUrlSha256,
  downloadAssetBlob,
  loadQrImagePreservingOriginal,
} from '../lib/media';
import { MonetagAdminPanel } from './MonetagAdminPanel';
import type {
  DownloadEntitlement,
  MasterVault,
  MonetagConfig,
  MonetagSwStatus,
  PaymentSubmission,
  ProofImage,
  PublicConfig,
  SubmissionStatus,
} from '../lib/types';

interface AdminDashboardProps {
  config: PublicConfig;
  monetagConfig: MonetagConfig;
  swStatus: MonetagSwStatus;
  swMessage: string;
  user: User | null;
  authReady: boolean;
  onBackToGallery: () => void;
}

type AdminTab = 'submissions' | 'wallet' | 'access' | 'monetag';

export function AdminDashboard({
  config,
  monetagConfig,
  swStatus,
  swMessage,
  user,
  authReady,
  onBackToGallery,
}: AdminDashboardProps) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [roleChecking, setRoleChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState<AdminTab>('submissions');
  const [filter, setFilter] = useState<'all' | SubmissionStatus>('all');
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [entitlements, setEntitlements] = useState<DownloadEntitlement[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  // Selected submission verification drawer
  const [selectedSub, setSelectedSub] = useState<PaymentSubmission | null>(null);
  const [adminNoteDraft, setAdminNoteDraft] = useState('');
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [proofLoading, setProofLoading] = useState(false);
  const [proofError, setProofError] = useState('');
  const [proofLightbox, setProofLightbox] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Wallet & QR settings draft
  const [btcAddressDraft, setBtcAddressDraft] = useState(config.btcAddress);
  const [isPlaceholderDraft, setIsPlaceholderDraft] = useState(config.isPlaceholderAddress);
  const [customQrDraft, setCustomQrDraft] = useState(config.customQrDataUrl);
  const [priceUsdDraft, setPriceUsdDraft] = useState(String(config.priceUsd));
  const [priceBtcNoteDraft, setPriceBtcNoteDraft] = useState(config.priceBtcNote);
  const [instructionsDraft, setInstructionsDraft] = useState(config.instructions);
  const [downloadsEnabledDraft, setDownloadsEnabledDraft] = useState(config.downloadsEnabled);
  const [walletSaving, setWalletSaving] = useState(false);
  const [walletMessage, setWalletMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  // Vault settings draft
  const [vaultDraft, setVaultDraft] = useState<MasterVault>(DEFAULT_MASTER_VAULT);
  const [vaultSaving, setVaultSaving] = useState(false);
  const [vaultMessage, setVaultMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [hashingBusy, setHashingBusy] = useState(false);

  // Keep wallet draft synced when config changes externally (only when not dirty)
  useEffect(() => {
    setBtcAddressDraft(config.btcAddress);
    setIsPlaceholderDraft(config.isPlaceholderAddress);
    setCustomQrDraft(config.customQrDataUrl);
    setPriceUsdDraft(String(config.priceUsd));
    setPriceBtcNoteDraft(config.priceBtcNote);
    setInstructionsDraft(config.instructions);
    setDownloadsEnabledDraft(config.downloadsEnabled);
  }, [
    config.btcAddress,
    config.isPlaceholderAddress,
    config.customQrDataUrl,
    config.priceUsd,
    config.priceBtcNote,
    config.instructions,
    config.downloadsEnabled,
  ]);

  // Verify admin authorization
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.emailVerified) {
      setIsAdmin(false);
      setRoleChecking(false);
      return;
    }
    if (user.email === PRIMARY_ADMIN_EMAIL) {
      setIsAdmin(true);
      setRoleChecking(false);
      return;
    }
    let active = true;
    setRoleChecking(true);
    getDoc(doc(db, 'admins', user.uid))
      .then((snap) => {
        if (active) {
          setIsAdmin(snap.exists());
          setRoleChecking(false);
        }
      })
      .catch(() => {
        if (active) {
          setIsAdmin(false);
          setRoleChecking(false);
        }
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Subscribe to all submissions when authenticated as admin
  useEffect(() => {
    if (!isAdmin) {
      setSubmissions([]);
      return;
    }
    setLoadingSubs(true);
    const q = query(collection(db, 'submissions'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs.map((d) => d.data() as PaymentSubmission);
        rows.sort((a, b) => {
          const at = a.createdAt?.toMillis?.() ?? 0;
          const bt = b.createdAt?.toMillis?.() ?? 0;
          return bt - at;
        });
        setSubmissions(rows);
        setLoadingSubs(false);
      },
      (error) => {
        setLoadingSubs(false);
        if (isPermissionError(error)) {
          handleFirestoreError(error, OperationType.LIST, 'submissions');
        }
      }
    );
    return unsubscribe;
  }, [isAdmin]);

  // Load entitlements & vault metadata when admin switches to Access tab
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    if (tab === 'access') {
      getDocs(query(collection(db, 'entitlements'), limit(100)))
        .then((snap) => {
          if (!cancelled) {
            setEntitlements(snap.docs.map((d) => d.data() as DownloadEntitlement));
          }
        })
        .catch((error) => {
          if (isPermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'entitlements');
          }
        });

      getDoc(doc(db, 'vault', 'master'))
        .then((snap) => {
          if (!cancelled && snap.exists()) {
            setVaultDraft(snap.data() as MasterVault);
          }
        })
        .catch((error) => {
          if (isPermissionError(error)) {
            handleFirestoreError(error, OperationType.GET, 'vault/master');
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isAdmin, tab]);

  // QR preview strictly mirrors the uploaded official QR image (never auto-generated).
  const uploadedQrPreview = customQrDraft.trim();

  const handleOpenSubmission = async (sub: PaymentSubmission) => {
    setSelectedSub(sub);
    setAdminNoteDraft(sub.adminNote || '');
    setProofUrl(null);
    setProofError('');
    setActionFeedback('');

    if (sub.hasScreenshot) {
      setProofLoading(true);
      const path = `submissions/${sub.id}/proof/image`;
      try {
        const snap = await getDoc(doc(db, 'submissions', sub.id, 'proof', 'image'));
        if (snap.exists()) {
          const data = snap.data() as ProofImage;
          setProofUrl(data.dataUrl);
        } else {
          setProofError('No screenshot file was found for this record.');
        }
      } catch (error) {
        if (isPermissionError(error)) {
          handleFirestoreError(error, OperationType.GET, path);
        }
        setProofError('Unable to retrieve screenshot.');
      } finally {
        setProofLoading(false);
      }
    }
  };

  const handleCopy = async (val: string, key: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleReviewDecision = async (
    sub: PaymentSubmission,
    nextStatus: SubmissionStatus,
    grantDownload: boolean
  ) => {
    if (!user) return;
    setActionBusy(true);
    setActionFeedback('');
    const note = adminNoteDraft.trim().slice(0, LIMITS.adminNoteMax);

    try {
      const batch = writeBatch(db);
      const subRef = doc(db, 'submissions', sub.id);
      batch.update(subRef, {
        status: nextStatus,
        downloadGranted: nextStatus === 'approved' ? grantDownload : false,
        adminNote: note,
        updatedAt: serverTimestamp(),
      });

      const entRef = doc(db, 'entitlements', sub.buyerUid);
      batch.set(entRef, {
        buyerUid: sub.buyerUid,
        submissionId: sub.id,
        buyerEmail: sub.buyerEmail,
        buyerName: sub.buyerName,
        txId: sub.txId,
        granted: nextStatus === 'approved' ? grantDownload : false,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });

      await batch.commit();

      const updated: PaymentSubmission = {
        ...sub,
        status: nextStatus,
        downloadGranted: nextStatus === 'approved' ? grantDownload : false,
        adminNote: note,
      };
      setSelectedSub(updated);
      setActionFeedback(
        nextStatus === 'approved'
          ? grantDownload
            ? 'Payment approved and original artwork download access granted.'
            : 'Payment approved. Download access remains paused until granted.'
          : 'Payment marked as rejected and download access revoked.'
      );
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.WRITE, `submissions/${sub.id}`);
      }
      setActionFeedback('Could not update payment status. Please try again.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteSubmission = async (sub: PaymentSubmission) => {
    if (!user) return;
    setActionBusy(true);
    setActionFeedback('');
    try {
      if (sub.hasScreenshot) {
        await deleteDoc(doc(db, 'submissions', sub.id, 'proof', 'image')).catch(() => {});
      }
      await deleteDoc(doc(db, 'submissions', sub.id));
      setSelectedSub(null);
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.DELETE, `submissions/${sub.id}`);
      }
      setActionFeedback('Failed to delete submission.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setWalletMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const preserved = await loadQrImagePreservingOriginal(file, LIMITS.qrDataUrlMax);
      setCustomQrDraft(preserved.dataUrl);
      setWalletMessage({
        type: 'ok',
        text: `${file.name} loaded with exact original pixels. Click Save Wallet Settings to publish it to the checkout page.`,
      });
    } catch (err) {
      setWalletMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to process QR image.',
      });
    } finally {
      if (qrFileInputRef.current) qrFileInputRef.current.value = '';
    }
  };

  const handleSaveWalletConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setWalletMessage(null);

    const addr = btcAddressDraft.trim();
    if (looksLikePrivateKeyOrSeed(addr)) {
      setWalletMessage({
        type: 'err',
        text: 'Security block: Private keys, WIF keys, xprv keys, and seed phrases are strictly forbidden. Enter only a public Bitcoin receiving address.',
      });
      return;
    }
    if (!REGEX_BTC_ADDRESS.test(addr)) {
      setWalletMessage({
        type: 'err',
        text: 'Enter a valid public Bitcoin address starting with bc1, 1, or 3.',
      });
      return;
    }

    const parsedPrice = Number(priceUsdDraft);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 1_000_000_000) {
      setWalletMessage({ type: 'err', text: 'Enter a valid USD valuation.' });
      return;
    }

    setWalletSaving(true);
    try {
      await setDoc(doc(db, 'config', 'public'), {
        btcAddress: addr,
        isPlaceholderAddress: isPlaceholderDraft,
        customQrDataUrl: customQrDraft,
        priceUsd: parsedPrice,
        priceBtcNote: priceBtcNoteDraft.trim().slice(0, LIMITS.priceBtcNoteMax),
        instructions: instructionsDraft.trim().slice(0, LIMITS.instructionsMax),
        downloadsEnabled: downloadsEnabledDraft,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      setWalletMessage({ type: 'ok', text: 'Wallet and payment settings published.' });
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.WRITE, 'config/public');
      }
      setWalletMessage({ type: 'err', text: 'Failed to save settings.' });
    } finally {
      setWalletSaving(false);
    }
  };

  const handleToggleGlobalDownloads = async (nextValue: boolean) => {
    if (!user) return;
    setVaultMessage(null);
    setVaultSaving(true);
    try {
      const snap = await getDoc(doc(db, 'config', 'public'));
      if (snap.exists()) {
        await updateDoc(doc(db, 'config', 'public'), {
          downloadsEnabled: nextValue,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      } else {
        await setDoc(doc(db, 'config', 'public'), {
          btcAddress: config.btcAddress,
          isPlaceholderAddress: config.isPlaceholderAddress,
          customQrDataUrl: config.customQrDataUrl,
          priceUsd: config.priceUsd,
          priceBtcNote: config.priceBtcNote,
          instructions: config.instructions,
          downloadsEnabled: nextValue,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      }
      setDownloadsEnabledDraft(nextValue);
      setVaultMessage({
        type: 'ok',
        text: nextValue
          ? 'Global artwork download access is now active for verified buyers.'
          : 'Global artwork download access has been paused for all buyers.',
      });
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.WRITE, 'config/public');
      }
      setVaultMessage({ type: 'err', text: 'Unable to update global download switch.' });
    } finally {
      setVaultSaving(false);
    }
  };

  const handleToggleEntitlement = async (ent: DownloadEntitlement) => {
    if (!user) return;
    setVaultMessage(null);
    const nextGranted = !ent.granted;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'entitlements', ent.buyerUid), {
        submissionId: ent.submissionId,
        buyerEmail: ent.buyerEmail,
        buyerName: ent.buyerName,
        txId: ent.txId,
        granted: nextGranted,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      batch.update(doc(db, 'submissions', ent.submissionId), {
        status: nextGranted ? 'approved' : 'approved',
        downloadGranted: nextGranted,
        adminNote: nextGranted ? 'Download access restored by administrator.' : 'Download access revoked by administrator.',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setEntitlements((prev) =>
        prev.map((item) => (item.buyerUid === ent.buyerUid ? { ...item, granted: nextGranted } : item))
      );
      setVaultMessage({
        type: 'ok',
        text: nextGranted
          ? `Download access granted to ${ent.buyerEmail}.`
          : `Download access revoked for ${ent.buyerEmail}.`,
      });
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.WRITE, `entitlements/${ent.buyerUid}`);
      }
      setVaultMessage({ type: 'err', text: 'Could not update buyer entitlement.' });
    }
  };

  const handleComputeSha = async () => {
    setHashingBusy(true);
    try {
      const hash = await computeUrlSha256(ARTWORK_IMAGE_PATH);
      setVaultDraft((prev) => ({ ...prev, sha256: hash }));
      setVaultMessage({ type: 'ok', text: 'Archival SHA-256 fingerprint computed from master asset.' });
    } catch {
      setVaultMessage({ type: 'err', text: 'Could not compute SHA-256 hash.' });
    } finally {
      setHashingBusy(false);
    }
  };

  const handleSaveVault = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setVaultMessage(null);

    const extUrl = vaultDraft.externalDownloadUrl.trim();
    if (extUrl && !REGEX_HTTPS_URL.test(extUrl)) {
      setVaultMessage({
        type: 'err',
        text: 'External master download URL must start with https:// or be left blank.',
      });
      return;
    }

    setVaultSaving(true);
    try {
      await setDoc(doc(db, 'vault', 'master'), {
        title: vaultDraft.title.trim().slice(0, LIMITS.titleMax) || DEFAULT_MASTER_VAULT.title,
        edition: vaultDraft.edition.trim().slice(0, LIMITS.editionMax) || DEFAULT_MASTER_VAULT.edition,
        fileName: vaultDraft.fileName.trim().slice(0, LIMITS.fileNameMax) || DEFAULT_MASTER_VAULT.fileName,
        resolutionNote: vaultDraft.resolutionNote.trim().slice(0, LIMITS.resolutionNoteMax),
        sha256: vaultDraft.sha256.trim().slice(0, LIMITS.sha256Max),
        externalDownloadUrl: extUrl.slice(0, LIMITS.externalUrlMax),
        certificateStatement: vaultDraft.certificateStatement.trim().slice(0, LIMITS.certificateStatementMax),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      setVaultMessage({ type: 'ok', text: 'Protected vault metadata saved.' });
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.WRITE, 'vault/master');
      }
      setVaultMessage({ type: 'err', text: 'Failed to save vault metadata.' });
    } finally {
      setVaultSaving(false);
    }
  };

  const handleAdminSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in failed. Please try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  // --- Gate 1: Auth loading ---
  if (!authReady || roleChecking) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6">
        <p className="text-xs tracking-[0.2em] uppercase text-[#857E70]">Verifying access…</p>
      </div>
    );
  }

  // --- Gate 2: Not signed in ---
  if (!user) {
    return (
      <section className="min-h-[75vh] flex items-center justify-center px-5 py-20">
        <div className="max-w-md w-full border gold-hairline bg-[#080808] p-8 sm:p-10 text-center">
          <Shield className="w-7 h-7 text-[#D4AF37] mx-auto mb-5" />
          <h1 className="font-display text-2xl tracking-[0.1em] text-[#F5F3EE]">
            Admin Console
          </h1>
          <p className="mt-3 text-sm text-[#B8AF9E] leading-relaxed">
            Authorized administrator sign-in is required to inspect Bitcoin transactions, manage
            wallet details, and release original artwork downloads.
          </p>
          {authError && (
            <p className="mt-4 text-xs text-[#E89A9A]">{authError}</p>
          )}
          <button
            type="button"
            onClick={handleAdminSignIn}
            disabled={authBusy}
            className="mt-8 w-full py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {authBusy ? 'Signing in…' : 'Sign In with Google'}
          </button>
          <button
            type="button"
            onClick={onBackToGallery}
            className="mt-5 inline-flex items-center gap-2 text-xs text-[#857E70] hover:text-[#F5F3EE] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to gallery</span>
          </button>
        </div>
      </section>
    );
  }

  // --- Gate 3: Signed in, but not an authorized admin ---
  if (!isAdmin) {
    return (
      <section className="min-h-[75vh] flex items-center justify-center px-5 py-20">
        <div className="max-w-md w-full border border-[#E89A9A]/35 bg-[#080808] p-8 sm:p-10 text-center">
          <Lock className="w-7 h-7 text-[#E89A9A] mx-auto mb-5" />
          <h1 className="font-display text-2xl tracking-[0.1em] text-[#F5F3EE]">
            Access Restricted
          </h1>
          <p className="mt-3 text-sm text-[#B8AF9E] leading-relaxed">
            You are signed in as <span className="text-[#F5F3EE]">{user.email}</span>, which does
            not hold administrator privileges for DARK.
          </p>
          <div className="mt-8 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => signOutUser()}
              className="w-full py-3.5 border gold-hairline text-[#F5F3EE] text-xs font-semibold tracking-[0.14em] uppercase hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors cursor-pointer"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={onBackToGallery}
              className="py-2 text-xs text-[#857E70] hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              Return to gallery
            </button>
          </div>
        </div>
      </section>
    );
  }

  const pendingCount = submissions.filter((s) => s.status === 'under_review').length;
  const approvedCount = submissions.filter((s) => s.status === 'approved').length;
  const filteredSubs =
    filter === 'all' ? submissions : submissions.filter((s) => s.status === filter);

  return (
    <section className="py-12 sm:py-16 px-5 sm:px-8 max-w-6xl mx-auto">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 border-b gold-hairline-subtle">
        <div>
          <button
            type="button"
            onClick={onBackToGallery}
            className="inline-flex items-center gap-2 text-xs text-[#857E70] hover:text-[#D4AF37] transition-colors mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Gallery</span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl text-[#F5F3EE] tracking-[0.06em]">
            Admin Console
          </h1>
          <p className="mt-2 text-xs text-[#857E70]">
            Signed in as <span className="text-[#B8AF9E]">{user.email}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => signOutUser()}
          className="inline-flex items-center gap-2 px-4 py-2.5 border border-white/15 text-xs text-[#B8AF9E] hover:border-[#D4AF37] hover:text-[#F5F3EE] transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Hairline 3-KPI Summary Strip */}
      <div className="grid grid-cols-3 border-b gold-hairline-subtle divide-x divide-white/10">
        <div className="py-6 pr-4">
          <p className="text-xs text-[#857E70]">Total Submissions</p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl text-[#F5F3EE] tabular-nums">
            {submissions.length}
          </p>
        </div>
        <div className="py-6 px-4 sm:px-8">
          <p className="text-xs text-[#857E70]">Pending Review</p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl text-[#D4AF37] tabular-nums">
            {pendingCount}
          </p>
        </div>
        <div className="py-6 pl-4 sm:pl-8">
          <p className="text-xs text-[#857E70]">Verified</p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl text-[#C9E2D0] tabular-nums">
            {approvedCount}
          </p>
        </div>
      </div>

      {/* Interactive Tab Bar */}
      <div className="mt-8 flex flex-wrap gap-1 border-b border-white/10">
        {(
          [
            ['submissions', 'Payment Submissions'],
            ['wallet', 'Wallet & QR Settings'],
            ['access', 'Download Access & Vault'],
            ['monetag', 'Monetag Ads'],
          ] as Array<[AdminTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-5 py-3 text-xs tracking-[0.12em] uppercase transition-colors border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
              tab === id
                ? 'border-[#D4AF37] text-[#F5F3EE]'
                : 'border-transparent text-[#857E70] hover:text-[#B8AF9E]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: PAYMENT SUBMISSIONS */}
      {tab === 'submissions' && (
        <div className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-1 bg-[#0A0A0A] p-1 border border-white/10">
              {(
                [
                  ['all', 'All'],
                  ['under_review', 'Under Review'],
                  ['approved', 'Approved'],
                  ['rejected', 'Rejected'],
                ] as Array<['all' | SubmissionStatus, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`px-3.5 py-2 text-xs transition-colors whitespace-nowrap cursor-pointer ${
                    filter === id
                      ? 'bg-[#D4AF37] text-black font-semibold'
                      : 'text-[#B8AF9E] hover:text-[#F5F3EE]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <p className="text-xs text-[#857E70]">
              Verify every TXID directly on the Bitcoin blockchain before approving.
            </p>
          </div>

          {loadingSubs ? (
            <div className="py-16 text-center text-sm text-[#857E70] border border-white/10 bg-[#070707]">
              Loading submissions…
            </div>
          ) : filteredSubs.length === 0 ? (
            <div className="py-16 text-center border border-white/10 bg-[#070707] px-6">
              <p className="font-display text-lg text-[#F5F3EE]">No payment submissions yet</p>
              <p className="mt-2 text-xs text-[#857E70]">
                Buyer proof submissions will appear here for manual blockchain verification.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border gold-hairline-subtle bg-[#070707]">
              <table className="w-full text-left border-collapse min-w-[740px]">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-[0.12em] text-[#857E70]">
                    <th className="py-4 px-5 font-medium">Buyer</th>
                    <th className="py-4 px-4 font-medium">Transaction ID</th>
                    <th className="py-4 px-4 font-medium">Amount</th>
                    <th className="py-4 px-4 font-medium">Proof</th>
                    <th className="py-4 px-4 font-medium">Status</th>
                    <th className="py-4 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-sm">
                  {filteredSubs.map((sub) => (
                    <tr key={sub.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-4 px-5">
                        <p className="text-[#F5F3EE] font-medium truncate max-w-[180px]">
                          {sub.buyerName}
                        </p>
                        <p className="text-xs text-[#857E70] truncate max-w-[180px]">
                          {sub.buyerEmail}
                        </p>
                      </td>
                      <td className="py-4 px-4 font-mono text-xs text-[#B8AF9E]">
                        <span title={sub.txId}>
                          {sub.txId.slice(0, 10)}…{sub.txId.slice(-8)}
                        </span>
                      </td>
                      <td className="py-4 px-4 font-mono text-xs text-[#F5F3EE] tabular-nums whitespace-nowrap">
                        {sub.btcAmount ? `${sub.btcAmount} BTC` : '—'}
                      </td>
                      <td className="py-4 px-4 text-xs text-[#B8AF9E] whitespace-nowrap">
                        {sub.hasScreenshot ? 'Screenshot attached' : 'TXID only'}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          {sub.status === 'approved' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#C9E2D0]" />
                              <span className="text-[#C9E2D0]">
                                {sub.downloadGranted ? 'Approved · Unlocked' : 'Approved · Locked'}
                              </span>
                            </>
                          ) : sub.status === 'rejected' ? (
                            <>
                              <XCircle className="w-3.5 h-3.5 text-[#E89A9A]" />
                              <span className="text-[#E89A9A]">Rejected</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                              <span className="text-[#D4AF37]">Under Review</span>
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenSubmission(sub)}
                          className="px-4 py-2 border gold-hairline text-xs text-[#F5F3EE] hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WALLET & QR SETTINGS */}
      {tab === 'wallet' && (
        <form
          onSubmit={handleSaveWalletConfig}
          className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
        >
          <div className="lg:col-span-7 border gold-hairline-subtle bg-[#070707] p-6 sm:p-8 flex flex-col gap-6">
            <div className="pb-4 border-b border-white/10">
              <h2 className="font-display text-lg text-[#F5F3EE] tracking-[0.06em]">
                Bitcoin Receiving Configuration
              </h2>
              <p className="mt-1 text-xs text-[#857E70]">
                Never enter private wallet keys, WIF keys, xprv strings, or seed phrases. Only public
                receiving addresses are stored here.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="admin-btc-address"
                  className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E]"
                >
                  Public Bitcoin Wallet Address (Mainnet Only)
                </label>
                {btcAddressDraft.trim() !== OFFICIAL_BTC_ADDRESS && (
                  <button
                    type="button"
                    onClick={() => {
                      setBtcAddressDraft(OFFICIAL_BTC_ADDRESS);
                      setIsPlaceholderDraft(false);
                    }}
                    className="text-[11px] text-[#D4AF37] hover:text-[#E9CB63] cursor-pointer whitespace-nowrap"
                  >
                    Use configured DARK address
                  </button>
                )}
              </div>
              <input
                id="admin-btc-address"
                type="text"
                value={btcAddressDraft}
                onChange={(e) => {
                  setBtcAddressDraft(e.target.value);
                  setIsPlaceholderDraft(false);
                }}
                placeholder="bc1q... / 1... / 3..."
                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs focus:border-[#D4AF37] focus:outline-none"
              />
              <label className="mt-3 inline-flex items-center gap-2.5 text-xs text-[#B8AF9E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPlaceholderDraft}
                  onChange={(e) => setIsPlaceholderDraft(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                <span>Display placeholder warning banner on payment panel</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="admin-price-usd"
                  className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
                >
                  Valuation (USD)
                </label>
                <input
                  id="admin-price-usd"
                  type="number"
                  min={1}
                  max={1000000000}
                  value={priceUsdDraft}
                  onChange={(e) => setPriceUsdDraft(e.target.value)}
                  className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs tabular-nums focus:border-[#D4AF37] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-[#857E70] tabular-nums">
                  Displayed as {formatUsd(Number(priceUsdDraft) || 0)} USD
                </p>
              </div>
              <div>
                <label
                  htmlFor="admin-btc-note"
                  className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
                >
                  BTC Amount Guidance
                </label>
                <input
                  id="admin-btc-note"
                  type="text"
                  maxLength={LIMITS.priceBtcNoteMax}
                  value={priceBtcNoteDraft}
                  onChange={(e) => setPriceBtcNoteDraft(e.target.value)}
                  className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-instructions"
                className="block text-xs tracking-[0.12em] uppercase text-[#B8AF9E] mb-2"
              >
                Payment Instructions
              </label>
              <textarea
                id="admin-instructions"
                rows={4}
                maxLength={LIMITS.instructionsMax}
                value={instructionsDraft}
                onChange={(e) => setInstructionsDraft(e.target.value)}
                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs leading-relaxed focus:border-[#D4AF37] focus:outline-none resize-none"
              />
            </div>

            {walletMessage && (
              <div
                className={`flex items-start gap-2.5 text-xs p-3.5 border ${
                  walletMessage.type === 'ok'
                    ? 'border-[#C9E2D0]/35 bg-[#C9E2D0]/5 text-[#C9E2D0]'
                    : 'border-[#E89A9A]/35 bg-[#E89A9A]/5 text-[#E89A9A]'
                }`}
              >
                {walletMessage.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{walletMessage.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={walletSaving}
              className="w-full sm:w-auto self-start px-8 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {walletSaving ? 'Saving…' : 'Save Wallet Settings'}
            </button>
          </div>

          {/* Right: QR Management */}
          <div className="lg:col-span-5 border gold-hairline-subtle bg-[#070707] p-6 sm:p-8 flex flex-col items-center text-center">
            <div className="flex items-center gap-2 mb-5">
              <QrCode className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="font-display text-sm tracking-[0.14em] uppercase text-[#F5F3EE]">
                QR Code Preview
              </h3>
            </div>

            <div className="p-3 bg-[#F5F3EE] border gold-hairline w-[228px] h-[228px] flex items-center justify-center">
              {uploadedQrPreview ? (
                <img
                  src={uploadedQrPreview}
                  alt="Uploaded official DARK Bitcoin payment QR"
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="p-3 text-center text-[11px] text-black/80 leading-relaxed">
                  No QR image uploaded yet. Upload{' '}
                  <span className="font-mono font-semibold">{QR_IMAGE_FILENAME}</span> below.
                </div>
              )}
            </div>

            <p className="mt-4 text-xs text-[#857E70] leading-relaxed">
              {uploadedQrPreview
                ? `Displaying your uploaded QR image (${QR_IMAGE_FILENAME}). Generated fallback QR codes are disabled.`
                : 'Generated QR codes are disabled so buyers only ever see your authentic uploaded QR image.'}
            </p>

            <input
              ref={qrFileInputRef}
              id="admin-qr-upload"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleQrUpload}
              className="sr-only"
            />
            <div className="mt-6 w-full flex flex-col gap-2.5">
              <label
                htmlFor="admin-qr-upload"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 border gold-hairline text-xs text-[#F5F3EE] uppercase tracking-[0.12em] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadedQrPreview ? `Replace ${QR_IMAGE_FILENAME}` : `Upload ${QR_IMAGE_FILENAME}`}</span>
              </label>
              {uploadedQrPreview && (
                <button
                  type="button"
                  onClick={() => downloadAssetBlob(uploadedQrPreview, QR_IMAGE_FILENAME)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-white/15 text-xs text-[#B8AF9E] hover:border-[#D4AF37] hover:text-[#F5F3EE] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download QR</span>
                </button>
              )}
              {uploadedQrPreview && (
                <button
                  type="button"
                  onClick={() => setCustomQrDraft('')}
                  className="w-full py-2 text-xs text-[#857E70] hover:text-[#E89A9A] transition-colors cursor-pointer"
                >
                  Remove uploaded QR
                </button>
              )}
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: DOWNLOAD ACCESS & VAULT */}
      {tab === 'access' && (
        <div className="mt-8 flex flex-col gap-8">
          {/* Global Download Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 border gold-hairline-subtle bg-[#070707] p-6 sm:p-8">
            <div>
              <h2 className="font-display text-lg text-[#F5F3EE] tracking-[0.06em]">
                Global Artwork Download Access
              </h2>
              <p className="mt-1.5 text-xs text-[#B8AF9E] leading-relaxed max-w-xl">
                When paused, Firestore security rules immediately block all buyers from reading the
                protected master vault, even if their payment was previously approved.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleToggleGlobalDownloads(!config.downloadsEnabled)}
              disabled={vaultSaving}
              className={`px-6 py-3 text-xs font-semibold tracking-[0.14em] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                config.downloadsEnabled
                  ? 'bg-[#D4AF37] text-black hover:bg-[#E9CB63]'
                  : 'border border-white/25 text-[#F5F3EE] hover:border-[#D4AF37]'
              }`}
            >
              {config.downloadsEnabled ? 'Downloads Active · Pause' : 'Downloads Paused · Enable'}
            </button>
          </div>

          {vaultMessage && (
            <div
              className={`flex items-start gap-2.5 text-xs p-3.5 border ${
                vaultMessage.type === 'ok'
                  ? 'border-[#C9E2D0]/35 bg-[#C9E2D0]/5 text-[#C9E2D0]'
                  : 'border-[#E89A9A]/35 bg-[#E89A9A]/5 text-[#E89A9A]'
              }`}
            >
              {vaultMessage.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{vaultMessage.text}</span>
            </div>
          )}

          {/* Buyer Entitlements Table */}
          <div className="border gold-hairline-subtle bg-[#070707] p-6 sm:p-8">
            <h3 className="font-display text-base text-[#F5F3EE] tracking-[0.08em] mb-4">
              Buyer Download Entitlements
            </h3>
            {entitlements.length === 0 ? (
              <p className="text-xs text-[#857E70]">
                No download entitlements have been issued yet. Approve a payment submission to
                grant access.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {entitlements.map((ent) => (
                  <div
                    key={ent.buyerUid}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-[#F5F3EE] font-medium truncate">
                        {ent.buyerName} <span className="text-[#857E70] font-normal">({ent.buyerEmail})</span>
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[#857E70] truncate">
                        TXID: {ent.txId}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <span
                        className={`text-xs ${ent.granted ? 'text-[#C9E2D0]' : 'text-[#E89A9A]'}`}
                      >
                        {ent.granted ? 'Granted' : 'Revoked'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleEntitlement(ent)}
                        className="px-4 py-2 border gold-hairline text-xs text-[#F5F3EE] hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {ent.granted ? 'Revoke Access' : 'Restore Access'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Protected Master Vault Metadata Form */}
          <form
            onSubmit={handleSaveVault}
            className="border gold-hairline-subtle bg-[#070707] p-6 sm:p-8 flex flex-col gap-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div>
                <h3 className="font-display text-base text-[#F5F3EE] tracking-[0.08em]">
                  Protected Master Vault Metadata
                </h3>
                <p className="mt-1 text-xs text-[#857E70]">
                  Strictly protected by Firestore rules. Readable only by admins and verified,
                  granted buyers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadAssetBlob(ARTWORK_IMAGE_PATH, vaultDraft.fileName || DEFAULT_MASTER_VAULT.fileName)}
                className="inline-flex items-center gap-2 px-4 py-2 border border-white/20 text-xs text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Test Download</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2">
                  Artwork Title
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.titleMax}
                  value={vaultDraft.title}
                  onChange={(e) => setVaultDraft((p) => ({ ...p, title: e.target.value }))}
                  className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2">
                  Edition Label
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.editionMax}
                  value={vaultDraft.edition}
                  onChange={(e) => setVaultDraft((p) => ({ ...p, edition: e.target.value }))}
                  className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2">
                  Delivery File Name
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.fileNameMax}
                  value={vaultDraft.fileName}
                  onChange={(e) => setVaultDraft((p) => ({ ...p, fileName: e.target.value }))}
                  className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2">
                  Private External Master URL (Optional)
                </label>
                <input
                  type="url"
                  maxLength={LIMITS.externalUrlMax}
                  value={vaultDraft.externalDownloadUrl}
                  onChange={(e) =>
                    setVaultDraft((p) => ({ ...p, externalDownloadUrl: e.target.value }))
                  }
                  placeholder="https://... (leave blank to deliver built-in master)"
                  className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs placeholder:text-[#857E70]/70 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2">
                SHA-256 Fingerprint
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  maxLength={LIMITS.sha256Max}
                  value={vaultDraft.sha256}
                  onChange={(e) => setVaultDraft((p) => ({ ...p, sha256: e.target.value }))}
                  placeholder="Compute or paste archival SHA-256 checksum"
                  className="flex-1 px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleComputeSha}
                  disabled={hashingBusy}
                  className="px-5 py-3 border gold-hairline text-xs text-[#D4AF37] uppercase tracking-[0.12em] hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer whitespace-nowrap"
                >
                  {hashingBusy ? 'Hashing…' : 'Compute SHA-256'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2">
                Certificate Statement
              </label>
              <textarea
                rows={3}
                maxLength={LIMITS.certificateStatementMax}
                value={vaultDraft.certificateStatement}
                onChange={(e) =>
                  setVaultDraft((p) => ({ ...p, certificateStatement: e.target.value }))
                }
                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs leading-relaxed focus:border-[#D4AF37] focus:outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={vaultSaving}
              className="w-full sm:w-auto self-start px-8 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {vaultSaving ? 'Saving…' : 'Save Vault Settings'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: MONETAG ADS */}
      {tab === 'monetag' && (
        <MonetagAdminPanel
          config={monetagConfig}
          adminUid={user.uid}
          swStatus={swStatus}
          swMessage={swMessage}
        />
      )}

      {/* VERIFICATION DRAWER MODAL */}
      {selectedSub && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect payment submission"
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-end"
          onClick={() => setSelectedSub(null)}
        >
          <div
            className="w-full max-w-xl h-full overflow-y-auto bg-[#070707] border-l gold-hairline p-6 sm:p-8 flex flex-col gap-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <p className="text-xs uppercase tracking-[0.14em] text-[#D4AF37]">
                  Manual Verification
                </p>
                <h2 className="mt-1 font-display text-xl text-[#F5F3EE]">
                  {selectedSub.buyerName}
                </h2>
                <p className="text-xs text-[#857E70]">{selectedSub.buyerEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSub(null)}
                aria-label="Close drawer"
                className="w-10 h-10 inline-flex items-center justify-center border border-white/15 text-[#F5F3EE] hover:border-[#D4AF37] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border border-[#D4AF37]/30 bg-[#D4AF37]/6 p-4 text-xs text-[#E9CB63] leading-relaxed">
              Confirm this transaction directly on the Bitcoin blockchain with sufficient
              confirmations before approving. Never approve based solely on an uploaded screenshot.
            </div>

            {/* Transaction ID + Safe Blockchain Link */}
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-[#857E70] mb-2">
                Transaction ID (TXID)
              </p>
              <div className="p-3.5 bg-black border border-white/15 font-mono text-xs text-[#F5F3EE] break-all">
                {selectedSub.txId}
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleCopy(selectedSub.txId, 'drawer-tx')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/20 text-xs text-[#F5F3EE] hover:border-[#D4AF37] cursor-pointer"
                >
                  {copiedId === 'drawer-tx' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy TXID</span>
                    </>
                  )}
                </button>
                {REGEX_TXID.test(selectedSub.txId) && (
                  <a
                    href={`https://mempool.space/tx/${encodeURIComponent(selectedSub.txId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border gold-hairline text-xs text-[#D4AF37] hover:bg-[#D4AF37] hover:text-black transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Check on mempool.space</span>
                  </a>
                )}
              </div>
            </div>

            {/* Additional metadata */}
            <dl className="grid grid-cols-2 gap-4 text-xs border-y border-white/10 py-5">
              <div>
                <dt className="text-[#857E70] uppercase tracking-[0.1em]">Reported BTC</dt>
                <dd className="mt-1 font-mono text-[#F5F3EE] tabular-nums">
                  {selectedSub.btcAmount || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-[#857E70] uppercase tracking-[0.1em]">Current Status</dt>
                <dd className="mt-1 text-[#F5F3EE]">
                  {selectedSub.status === 'approved'
                    ? selectedSub.downloadGranted
                      ? 'Approved · Download Unlocked'
                      : 'Approved · Download Locked'
                    : selectedSub.status === 'rejected'
                      ? 'Rejected'
                      : 'Under Review'}
                </dd>
              </div>
              {selectedSub.senderWallet && (
                <div className="col-span-2">
                  <dt className="text-[#857E70] uppercase tracking-[0.1em]">Sender Wallet</dt>
                  <dd className="mt-1 font-mono text-[#B8AF9E] break-all">
                    {selectedSub.senderWallet}
                  </dd>
                </div>
              )}
              {selectedSub.notes && (
                <div className="col-span-2">
                  <dt className="text-[#857E70] uppercase tracking-[0.1em]">Buyer Notes</dt>
                  <dd className="mt-1 text-[#F5F3EE] leading-relaxed">{selectedSub.notes}</dd>
                </div>
              )}
            </dl>

            {/* Uploaded Screenshot */}
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-[#857E70] mb-2">
                Uploaded Screenshot
              </p>
              {!selectedSub.hasScreenshot ? (
                <p className="text-xs text-[#857E70]">No screenshot attached to this submission.</p>
              ) : proofLoading ? (
                <p className="text-xs text-[#857E70]">Loading proof screenshot…</p>
              ) : proofError ? (
                <p className="text-xs text-[#E89A9A]">{proofError}</p>
              ) : proofUrl ? (
                <button
                  type="button"
                  onClick={() => setProofLightbox(true)}
                  className="w-full border gold-hairline bg-black p-2 hover:border-[#D4AF37] transition-colors cursor-pointer text-left"
                >
                  <img
                    src={proofUrl}
                    alt="Buyer uploaded payment receipt screenshot"
                    className="w-full max-h-64 object-contain"
                  />
                  <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#D4AF37]">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Click to enlarge screenshot</span>
                  </span>
                </button>
              ) : null}
            </div>

            {/* Admin Note */}
            <div>
              <label
                htmlFor="admin-note-drawer"
                className="block text-xs uppercase tracking-[0.12em] text-[#857E70] mb-2"
              >
                Administrator Verification Note
              </label>
              <textarea
                id="admin-note-drawer"
                rows={3}
                maxLength={LIMITS.adminNoteMax}
                value={adminNoteDraft}
                onChange={(e) => setAdminNoteDraft(e.target.value)}
                placeholder="Confirm block height, received BTC amount, or reason for rejection…"
                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] text-xs focus:border-[#D4AF37] focus:outline-none resize-none"
              />
            </div>

            {actionFeedback && (
              <p className="text-xs text-[#D4AF37] border border-[#D4AF37]/30 bg-[#D4AF37]/8 p-3">
                {actionFeedback}
              </p>
            )}

            {/* Decision Buttons */}
            <div className="flex flex-col gap-3 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleReviewDecision(selectedSub, 'approved', true)}
                className="w-full py-3.5 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#E9CB63] disabled:opacity-50 transition-colors cursor-pointer"
              >
                Approve &amp; Grant Download
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleReviewDecision(selectedSub, 'approved', false)}
                  className="py-3 border border-white/20 text-[#F5F3EE] text-xs uppercase tracking-[0.1em] hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer"
                >
                  Approve Only
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleReviewDecision(selectedSub, 'rejected', false)}
                  className="py-3 border border-[#E89A9A]/40 text-[#E89A9A] text-xs uppercase tracking-[0.1em] hover:bg-[#E89A9A]/10 disabled:opacity-50 cursor-pointer"
                >
                  Reject Payment
                </button>
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleDeleteSubmission(selectedSub)}
                className="mt-4 inline-flex items-center justify-center gap-2 py-2.5 text-xs text-[#857E70] hover:text-[#E89A9A] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Submission</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Proof Lightbox */}
      {proofLightbox && proofUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full size screenshot"
          className="fixed inset-0 z-[60] bg-black/96 flex items-center justify-center p-6"
          onClick={() => setProofLightbox(false)}
        >
          <div className="max-w-4xl w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end mb-3">
              <button
                type="button"
                onClick={() => setProofLightbox(false)}
                className="px-4 py-2 border gold-hairline text-xs text-[#F5F3EE] hover:bg-[#D4AF37] hover:text-black cursor-pointer"
              >
                Close
              </button>
            </div>
            <img
              src={proofUrl}
              alt="Enlarged payment confirmation screenshot"
              className="w-full max-h-[82vh] object-contain border gold-hairline"
            />
          </div>
        </div>
      )}
    </section>
  );
}
