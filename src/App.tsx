import { ArrowDownRight } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { ArtworkViewer } from './components/ArtworkViewer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { MonetagAdSlot, useMonetagServiceWorker } from './components/MonetagAdSlot';
import { PaymentSection } from './components/PaymentSection';
import {
  ARTWORK_LABEL,
  ARTWORK_TITLE,
  BRAND_NAME,
  BRAND_TAGLINE,
  DEFAULT_MONETAG_CONFIG,
  DEFAULT_PUBLIC_CONFIG,
  formatUsd,
} from './lib/constants';
import { auth, db } from './lib/firebase';
import type { MonetagConfig, PublicConfig } from './lib/types';

function DarkApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_PUBLIC_CONFIG);
  const [monetagConfig, setMonetagConfig] = useState<MonetagConfig>(DEFAULT_MONETAG_CONFIG);
  const [activeView, setActiveView] = useState<'gallery' | 'admin'>(() =>
    window.location.hash === '#admin' ? 'admin' : 'gallery'
  );
  const [paymentExpanded, setPaymentExpanded] = useState(false);

  const swState = useMonetagServiceWorker(monetagConfig, activeView === 'gallery');

  // Sync Firebase Auth readiness
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Subscribe to public wallet/pricing configuration (falls back to placeholder defaults if unset)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'config', 'public'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PublicConfig>;
          setConfig({
            btcAddress: data.btcAddress || DEFAULT_PUBLIC_CONFIG.btcAddress,
            isPlaceholderAddress:
              typeof data.isPlaceholderAddress === 'boolean'
                ? data.isPlaceholderAddress
                : DEFAULT_PUBLIC_CONFIG.isPlaceholderAddress,
            customQrDataUrl: data.customQrDataUrl ?? '',
            priceUsd:
              typeof data.priceUsd === 'number' && data.priceUsd > 0
                ? data.priceUsd
                : DEFAULT_PUBLIC_CONFIG.priceUsd,
            priceBtcNote: data.priceBtcNote ?? DEFAULT_PUBLIC_CONFIG.priceBtcNote,
            instructions: data.instructions || DEFAULT_PUBLIC_CONFIG.instructions,
            downloadsEnabled:
              typeof data.downloadsEnabled === 'boolean' ? data.downloadsEnabled : true,
            updatedAt: data.updatedAt,
            updatedBy: data.updatedBy,
          });
        } else {
          setConfig(DEFAULT_PUBLIC_CONFIG);
        }
      },
      () => {
        // Keep safe default placeholder config if initial fetch is unavailable
        setConfig(DEFAULT_PUBLIC_CONFIG);
      }
    );
    return unsubscribe;
  }, []);

  // Subscribe to Monetag advertising configuration (defaults strictly OFF until verified & approved)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'config', 'monetag'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<MonetagConfig>;
          setMonetagConfig({
            enabled: Boolean(data.enabled),
            siteVerified: Boolean(data.siteVerified),
            siteApproved: Boolean(data.siteApproved),
            publisherId: data.publisherId ?? '',
            domain: data.domain || DEFAULT_MONETAG_CONFIG.domain,
            serviceWorkerZoneId: data.serviceWorkerZoneId ?? DEFAULT_MONETAG_CONFIG.serviceWorkerZoneId,
            serviceWorkerEnabled:
              typeof data.serviceWorkerEnabled === 'boolean' ? data.serviceWorkerEnabled : true,
            headerBannerEnabled: Boolean(data.headerBannerEnabled),
            headerBannerZoneId: data.headerBannerZoneId ?? '',
            footerBannerEnabled: Boolean(data.footerBannerEnabled),
            footerBannerZoneId: data.footerBannerZoneId ?? '',
            desktopAdEnabled: Boolean(data.desktopAdEnabled),
            desktopAdZoneId: data.desktopAdZoneId ?? '',
            mobileAdEnabled: Boolean(data.mobileAdEnabled),
            mobileAdZoneId: data.mobileAdZoneId ?? '',
            updatedAt: data.updatedAt,
            updatedBy: data.updatedBy,
          });
        } else {
          setMonetagConfig(DEFAULT_MONETAG_CONFIG);
        }
      },
      () => {
        setMonetagConfig(DEFAULT_MONETAG_CONFIG);
      }
    );
    return unsubscribe;
  }, []);

  // Sync hash routing
  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        setActiveView('admin');
      } else {
        setActiveView('gallery');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateGallery = (sectionId?: string) => {
    setActiveView('gallery');
    window.history.replaceState(null, '', sectionId ? `#${sectionId}` : '#');
    if (!sectionId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    requestAnimationFrame(() => {
      const target = document.getElementById(sectionId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const navigateAdmin = () => {
    setActiveView('admin');
    window.history.replaceState(null, '', '#admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPaymentSection = () => {
    setPaymentExpanded(true);
    setActiveView('gallery');
    window.history.replaceState(null, '', '#acquisition');
    requestAnimationFrame(() => {
      const target = document.getElementById('acquisition');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className="min-h-screen bg-black text-[#F5F3EE] flex flex-col">
      <Header
        activeView={activeView}
        onNavigateGallery={navigateGallery}
        onNavigateAdmin={navigateAdmin}
        onOpenPayment={openPaymentSection}
      />

      <main className="flex-1">
        {activeView === 'admin' ? (
          <AdminDashboard
            config={config}
            monetagConfig={monetagConfig}
            swStatus={swState.status}
            swMessage={swState.message}
            user={user}
            authReady={authReady}
            onBackToGallery={() => navigateGallery()}
          />
        ) : (
          <>
            {/* HEADER BANNER SLOT — strictly below navigation and above artwork showcase */}
            <MonetagAdSlot
              placement="header"
              zoneId={monetagConfig.headerBannerZoneId}
              domain={monetagConfig.domain}
            />

            {/* HERO — SINGLE EXCLUSIVE MASTERPIECE */}
            <section
              id="masterpiece"
              className="relative pt-10 sm:pt-14 pb-20 sm:pb-24 px-0 sm:px-8 overflow-hidden"
            >
              <div className="max-w-7xl mx-auto flex flex-col items-center text-center">
                {/* Quiet unboxed kicker */}
                <p className="px-5 text-[11px] sm:text-xs tracking-[0.26em] uppercase text-[#D4AF37] mb-7">
                  {ARTWORK_LABEL}
                  <span aria-hidden="true" className="mx-3 text-[#857E70]">
                    ·
                  </span>
                  <span className="text-[#B8AF9E]">Edition 1 of 1</span>
                </p>

                {/* Monumental single artwork frame */}
                <div className="w-full px-0 sm:px-2">
                  <ArtworkViewer />
                </div>

                {/* Title, Tagline, Price & Dominant Primary CTA */}
                <div className="mt-10 sm:mt-12 px-5 max-w-3xl mx-auto">
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-medium tracking-[0.14em] gold-shimmer-text text-balance">
                    {ARTWORK_TITLE}
                  </h1>

                  <p className="mt-5 font-display text-xs sm:text-sm tracking-[0.28em] uppercase text-[#F5F3EE]/90">
                    {BRAND_TAGLINE}
                  </p>

                  {/* Hairline Divider */}
                  <div
                    aria-hidden="true"
                    className="w-24 h-px bg-[#D4AF37]/45 mx-auto my-8"
                  />

                  <div className="flex flex-col items-center gap-2">
                    <p className="text-[11px] tracking-[0.22em] uppercase text-[#857E70]">
                      {ARTWORK_LABEL}
                    </p>
                    <p className="font-display text-3xl sm:text-4xl tracking-[0.06em] text-[#F5F3EE] tabular-nums">
                      {formatUsd(config.priceUsd)}{' '}
                      <span className="text-base sm:text-lg text-[#D4AF37] tracking-[0.16em]">
                        USD
                      </span>
                    </p>
                  </div>

                  <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={openPaymentSection}
                      className="w-full sm:w-auto px-10 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.2em] uppercase hover:bg-[#E9CB63] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Buy with Bitcoin
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateGallery('provenance')}
                      className="inline-flex items-center gap-1.5 px-5 py-3 text-xs tracking-[0.14em] uppercase text-[#B8AF9E] hover:text-[#F5F3EE] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Provenance Dossier</span>
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* PROVENANCE & ACCESSION LEDGER */}
            <section
              id="provenance"
              className="py-20 sm:py-28 px-5 sm:px-8 border-t gold-hairline-subtle bg-[#030303]"
            >
              <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
                <div className="lg:col-span-7">
                  <p className="text-xs tracking-[0.18em] uppercase text-[#D4AF37] mb-3">
                    Curatorial Monograph
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl text-[#F5F3EE] tracking-[0.06em] mb-7 text-balance">
                    A Singular Monument to Sovereign Value
                  </h2>
                  <p className="drop-cap-gold text-sm sm:text-base text-[#B8AF9E] leading-[1.85] max-w-[65ch]">
                    Conceived as an unrepeatable digital artifact, {ARTWORK_TITLE} stands alone in
                    the DARK archive. Seated on carved obsidian veined with molten gold, the
                    sovereign presides beneath a luminous lunar halo where celestial Bitcoin sigils
                    drift in silent orbit. There is no catalog, no secondary edition, and no copy.
                  </p>
                  <p className="mt-6 text-sm sm:text-base text-[#B8AF9E] leading-[1.85] max-w-[65ch]">
                    Ownership passes directly from the house to a single verified collector through
                    on-chain Bitcoin settlement. Only after independent confirmation on the Bitcoin
                    ledger is the original archival master unlocked alongside its signed provenance
                    certificate.
                  </p>

                  {/* Three-step editorial protocol */}
                  <div className="mt-12 pt-8 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-8">
                    <div>
                      <p className="font-mono text-xs text-[#D4AF37] mb-2">01.</p>
                      <h3 className="font-display text-sm text-[#F5F3EE] tracking-[0.08em] mb-2">
                        On-Chain Settlement
                      </h3>
                      <p className="text-xs text-[#857E70] leading-relaxed">
                        Send Bitcoin directly to the verified DARK receiving address.
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-xs text-[#D4AF37] mb-2">02.</p>
                      <h3 className="font-display text-sm text-[#F5F3EE] tracking-[0.08em] mb-2">
                        Manual Verification
                      </h3>
                      <p className="text-xs text-[#857E70] leading-relaxed">
                        Submit your TXID. The administrator inspects the blockchain directly.
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-xs text-[#D4AF37] mb-2">03.</p>
                      <h3 className="font-display text-sm text-[#F5F3EE] tracking-[0.08em] mb-2">
                        Master Handover
                      </h3>
                      <p className="text-xs text-[#857E70] leading-relaxed">
                        Download access opens strictly after payment is formally approved.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Museum Accession Metadata Grid */}
                <div className="lg:col-span-5 border gold-hairline bg-[#080808] p-7 sm:p-9">
                  <p className="font-display text-xs tracking-[0.22em] uppercase text-[#D4AF37] pb-5 border-b border-white/10">
                    Accession Record
                  </p>
                  <dl className="divide-y divide-white/10 text-sm">
                    <div className="py-4 flex items-baseline justify-between gap-4">
                      <dt className="text-xs text-[#857E70]">Accession</dt>
                      <dd className="font-mono text-xs text-[#F5F3EE]">DRK-1999-001</dd>
                    </div>
                    <div className="py-4 flex items-baseline justify-between gap-4">
                      <dt className="text-xs text-[#857E70]">Title</dt>
                      <dd className="font-display text-xs tracking-[0.1em] text-[#F5F3EE]">
                        {ARTWORK_TITLE}
                      </dd>
                    </div>
                    <div className="py-4 flex items-baseline justify-between gap-4">
                      <dt className="text-xs text-[#857E70]">Edition</dt>
                      <dd className="text-xs text-[#F5F3EE]">Single Original (1 of 1)</dd>
                    </div>
                    <div className="py-4 flex items-baseline justify-between gap-4">
                      <dt className="text-xs text-[#857E70]">Valuation</dt>
                      <dd className="font-mono text-xs text-[#D4AF37] tabular-nums">
                        {formatUsd(config.priceUsd)} USD
                      </dd>
                    </div>
                    <div className="py-4 flex items-baseline justify-between gap-4">
                      <dt className="text-xs text-[#857E70]">Settlement</dt>
                      <dd className="text-xs text-[#F5F3EE]">Bitcoin (Manual Review)</dd>
                    </div>
                    <div className="py-4 flex items-baseline justify-between gap-4">
                      <dt className="text-xs text-[#857E70]">Vault Delivery</dt>
                      <dd className="text-xs text-[#F5F3EE]">
                        {config.downloadsEnabled ? 'Enabled for Verified Owner' : 'Paused by Admin'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </section>

            {/* RESPONSIVE AD SLOTS — mutually exclusive (Desktop >= 1024px vs Mobile < 1024px), away from artwork and Bitcoin QR */}
            <MonetagAdSlot
              placement="desktop"
              zoneId={monetagConfig.desktopAdZoneId}
              domain={monetagConfig.domain}
            />
            <MonetagAdSlot
              placement="mobile"
              zoneId={monetagConfig.mobileAdZoneId}
              domain={monetagConfig.domain}
            />

            {/* BITCOIN MANUAL PAYMENT SECTION (strictly isolated from advertising) */}
            <PaymentSection
              config={config}
              user={user}
              authReady={authReady}
              isExpanded={paymentExpanded}
              onExpand={() => setPaymentExpanded(true)}
            />

            {/* FOOTER BANNER SLOT — strictly after acquisition desk and above footer */}
            <MonetagAdSlot
              placement="footer"
              zoneId={monetagConfig.footerBannerZoneId}
              domain={monetagConfig.domain}
            />
          </>
        )}
      </main>

      {/* FOOTER */}
      <footer className="border-t gold-hairline-subtle bg-black py-10 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div>
            <p className="font-display text-sm tracking-[0.2em] text-[#F5F3EE]">
              {BRAND_NAME} © 1999
            </p>
            <p className="mt-1 text-xs text-[#857E70]">Own the Extraordinary.</p>
          </div>
          <div className="flex items-center gap-6 text-xs text-[#857E70]">
            <button
              type="button"
              onClick={() => navigateGallery('masterpiece')}
              className="hover:text-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
            >
              Masterpiece
            </button>
            <button
              type="button"
              onClick={() => openPaymentSection()}
              className="hover:text-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
            >
              Acquisition
            </button>
            <button
              type="button"
              onClick={navigateAdmin}
              className="hover:text-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
            >
              Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DarkApp />
    </ErrorBoundary>
  );
}
