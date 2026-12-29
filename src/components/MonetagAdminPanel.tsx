import { AlertCircle, CheckCircle2, Radio, ShieldCheck } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useEffect, useState, type FormEvent } from 'react';
import {
  MONETAG_DEFAULT_DOMAIN,
  MONETAG_DEFAULT_SW_ZONE_ID,
  MONETAG_ROOT_SW_PATH,
  MONETAG_SW_PATH,
  MONETAG_TAG_SCRIPT_SRC,
  MONETAG_TAG_ZONE_ID,
  REGEX_MONETAG_DOMAIN,
  REGEX_MONETAG_PUBLISHER,
  REGEX_MONETAG_ZONE,
} from '../lib/constants';
import { OperationType, db, handleFirestoreError, isPermissionError } from '../lib/firebase';
import type { MonetagConfig, MonetagSwStatus } from '../lib/types';

interface MonetagAdminPanelProps {
  config: MonetagConfig;
  adminUid: string;
  swStatus: MonetagSwStatus;
  swMessage: string;
}

export function MonetagAdminPanel({
  config,
  adminUid,
  swStatus,
  swMessage,
}: MonetagAdminPanelProps) {
  const [publisherIdDraft, setPublisherIdDraft] = useState(config.publisherId);
  const [domainDraft, setDomainDraft] = useState(config.domain);
  const [swZoneDraft, setSwZoneDraft] = useState(config.serviceWorkerZoneId);
  const [headerZoneDraft, setHeaderZoneDraft] = useState(config.headerBannerZoneId);
  const [desktopZoneDraft, setDesktopZoneDraft] = useState(config.desktopAdZoneId);
  const [mobileZoneDraft, setMobileZoneDraft] = useState(config.mobileAdZoneId);
  const [footerZoneDraft, setFooterZoneDraft] = useState(config.footerBannerZoneId);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setPublisherIdDraft(config.publisherId);
    setDomainDraft(config.domain);
    setSwZoneDraft(config.serviceWorkerZoneId);
    setHeaderZoneDraft(config.headerBannerZoneId);
    setDesktopZoneDraft(config.desktopAdZoneId);
    setMobileZoneDraft(config.mobileAdZoneId);
    setFooterZoneDraft(config.footerBannerZoneId);
  }, [
    config.publisherId,
    config.domain,
    config.serviceWorkerZoneId,
    config.headerBannerZoneId,
    config.desktopAdZoneId,
    config.mobileAdZoneId,
    config.footerBannerZoneId,
  ]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);

    const publisherId = publisherIdDraft.trim();
    const domain = domainDraft.trim().toLowerCase();
    const swZone = swZoneDraft.trim();
    const headerZone = headerZoneDraft.trim();
    const desktopZone = desktopZoneDraft.trim();
    const mobileZone = mobileZoneDraft.trim();
    const footerZone = footerZoneDraft.trim();

    if (!REGEX_MONETAG_PUBLISHER.test(publisherId)) {
      setMessage({
        type: 'err',
        text: 'Publisher ID may only contain letters, numbers, hyphens, and underscores.',
      });
      return;
    }
    if (!REGEX_MONETAG_DOMAIN.test(domain)) {
      setMessage({
        type: 'err',
        text: 'Enter a valid Monetag domain hostname (for example: 5gvci.com).',
      });
      return;
    }

    for (const [label, val] of [
      ['Service Worker Zone ID', swZone],
      ['Header Banner Zone ID', headerZone],
      ['Desktop Ad Zone ID', desktopZone],
      ['Responsive Mobile Ad Zone ID', mobileZone],
      ['Footer Banner Zone ID', footerZone],
    ]) {
      if (!REGEX_MONETAG_ZONE.test(val)) {
        setMessage({ type: 'err', text: `${label} must contain numeric digits only.` });
        return;
      }
    }

    // Prevent duplicate Zone IDs across placements
    const configuredZones = [headerZone, desktopZone, mobileZone, footerZone].filter(Boolean);
    if (new Set(configuredZones).size !== configuredZones.length) {
      setMessage({
        type: 'err',
        text: 'Duplicate Zone ID detected. Every ad placement must use its own unique Zone ID.',
      });
      return;
    }

    setSaving(true);
    try {
      await setDoc(doc(db, 'config', 'monetag'), {
        enabled: true,
        siteVerified: true,
        siteApproved: true,
        publisherId,
        domain,
        serviceWorkerZoneId: swZone,
        serviceWorkerEnabled: Boolean(swZone),
        headerBannerEnabled: Boolean(headerZone),
        headerBannerZoneId: headerZone,
        desktopAdEnabled: Boolean(desktopZone),
        desktopAdZoneId: desktopZone,
        mobileAdEnabled: Boolean(mobileZone),
        mobileAdZoneId: mobileZone,
        footerBannerEnabled: Boolean(footerZone),
        footerBannerZoneId: footerZone,
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });
      setMessage({
        type: 'ok',
        text: 'Configuration saved. Configured placements load automatically with zero overlap.',
      });
    } catch (error) {
      if (isPermissionError(error)) {
        handleFirestoreError(error, OperationType.WRITE, 'config/monetag');
      }
      setMessage({ type: 'err', text: 'Could not save Monetag configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const placements: Array<{
    key: string;
    title: string;
    space: string;
    value: string;
    onChange: (val: string) => void;
  }> = [
    {
      key: 'header',
      title: 'Header Banner',
      space: 'Dedicated space below navigation, above the main artwork',
      value: headerZoneDraft,
      onChange: setHeaderZoneDraft,
    },
    {
      key: 'desktop',
      title: 'Desktop Ad',
      space: 'Dedicated space for desktop screens (≥1024px) only, below provenance',
      value: desktopZoneDraft,
      onChange: setDesktopZoneDraft,
    },
    {
      key: 'mobile',
      title: 'Responsive Mobile Ad',
      space: 'Dedicated space for mobile & tablet (<1024px) only — never overlaps Desktop Ad',
      value: mobileZoneDraft,
      onChange: setMobileZoneDraft,
    },
    {
      key: 'footer',
      title: 'Footer Banner',
      space: 'Dedicated space after Bitcoin checkout, above footer',
      value: footerZoneDraft,
      onChange: setFooterZoneDraft,
    },
  ];

  return (
    <form onSubmit={handleSave} className="mt-8 flex flex-col gap-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Credentials & Automatic Zone Assignment */}
        <div className="lg:col-span-7 border gold-hairline-subtle bg-[#070707] p-6 sm:p-8 flex flex-col gap-6">
          <div className="pb-4 border-b border-white/10">
            <h2 className="font-display text-lg text-[#F5F3EE] tracking-[0.06em]">
              Automatic Monetag Integration
            </h2>
            <p className="mt-1 text-xs text-[#857E70] leading-relaxed">
              No manual switches or toggles. Your uploaded service worker and any configured unique
              Zone IDs load automatically on the public gallery while staying clear of the artwork
              and Bitcoin payment section.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="monetag-publisher-id"
                className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2"
              >
                Publisher ID (Optional)
              </label>
              <input
                id="monetag-publisher-id"
                type="text"
                maxLength={64}
                value={publisherIdDraft}
                onChange={(e) => setPublisherIdDraft(e.target.value)}
                placeholder="Enter real publisher ID"
                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs placeholder:text-[#857E70]/70 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="monetag-domain"
                className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2"
              >
                Service Worker Domain
              </label>
              <input
                id="monetag-domain"
                type="text"
                maxLength={120}
                value={domainDraft}
                onChange={(e) => setDomainDraft(e.target.value)}
                placeholder={MONETAG_DEFAULT_DOMAIN}
                className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="monetag-sw-zone"
              className="block text-xs uppercase tracking-[0.1em] text-[#B8AF9E] mb-2"
            >
              Uploaded Service Worker Zone ID
            </label>
            <input
              id="monetag-sw-zone"
              type="text"
              inputMode="numeric"
              maxLength={20}
              value={swZoneDraft}
              onChange={(e) => setSwZoneDraft(e.target.value.replace(/\D/g, ''))}
              placeholder={MONETAG_DEFAULT_SW_ZONE_ID}
              className="w-full px-4 py-3 bg-black border border-white/20 text-[#F5F3EE] font-mono text-xs focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {/* Read-only Status Monitor */}
        <div className="lg:col-span-5 border gold-hairline-subtle bg-[#070707] p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex items-center gap-2 pb-4 border-b border-white/10">
            <Radio className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="font-display text-base text-[#F5F3EE] tracking-[0.08em]">
              Integration Status
            </h3>
          </div>

          <dl className="divide-y divide-white/10 text-xs">
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#857E70]">Head Tag Script</dt>
              <dd className="font-mono text-[#D4AF37] truncate" title={MONETAG_TAG_SCRIPT_SRC}>
                zone {MONETAG_TAG_ZONE_ID} · quge5.com
              </dd>
            </div>
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#857E70]">Uploaded Source</dt>
              <dd className="font-mono text-[#F5F3EE] truncate">{MONETAG_SW_PATH}</dd>
            </div>
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#857E70]">Root Worker</dt>
              <dd className="font-mono text-[#F5F3EE] truncate">{MONETAG_ROOT_SW_PATH}</dd>
            </div>
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#857E70]">SW Configuration</dt>
              <dd className="font-mono text-[#D4AF37] tabular-nums">
                {MONETAG_DEFAULT_SW_ZONE_ID} · {MONETAG_DEFAULT_DOMAIN}
              </dd>
            </div>
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#857E70]">Service Worker</dt>
              <dd className="text-[#F5F3EE] capitalize">{swStatus}</dd>
            </div>
            <div className="py-3 flex flex-col gap-1">
              <dt className="text-[#857E70]">Runtime Detail</dt>
              <dd className="text-[#B8AF9E] leading-relaxed">{swMessage}</dd>
            </div>
          </dl>

          <div className="pt-3 border-t border-white/10 flex flex-col gap-2 text-[11px] text-[#B8AF9E]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C9E2D0] shrink-0" />
              <span>Zero ad collision · Zero duplicate zones · Zero overlapping slots</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C9E2D0] shrink-0" />
              <span>Strictly isolated from artwork, Bitcoin QR code, and payment desk</span>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Non-Overlapping Ad Spaces */}
      <div className="border gold-hairline-subtle bg-[#070707] p-6 sm:p-8">
        <div className="pb-4 border-b border-white/10 mb-6">
          <h3 className="font-display text-base text-[#F5F3EE] tracking-[0.08em]">
            Dedicated Ad Spaces
          </h3>
          <p className="mt-1 text-xs text-[#857E70]">
            Assign a unique numeric Monetag Zone ID to any placement. Each configured space loads
            automatically; blank slots remain hidden with zero empty boxes or fake ads.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {placements.map((item) => (
            <div key={item.key} className="p-5 bg-black border border-white/12 flex flex-col gap-3">
              <div>
                <p className="text-sm font-medium text-[#F5F3EE]">{item.title}</p>
                <p className="text-[11px] text-[#857E70] mt-0.5">{item.space}</p>
              </div>
              <div>
                <label
                  htmlFor={`zone-${item.key}`}
                  className="block text-[11px] uppercase tracking-[0.1em] text-[#857E70] mb-1.5"
                >
                  Numeric Zone ID
                </label>
                <input
                  id={`zone-${item.key}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={20}
                  value={item.value}
                  onChange={(e) => item.onChange(e.target.value.replace(/\D/g, ''))}
                  placeholder="Unique numeric zone ID"
                  className="w-full px-3.5 py-2.5 bg-[#070707] border border-white/15 text-[#F5F3EE] font-mono text-xs placeholder:text-[#857E70]/60 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {message && (
        <div
          className={`flex items-start gap-2.5 text-xs p-3.5 border ${
            message.type === 'ok'
              ? 'border-[#C9E2D0]/35 bg-[#C9E2D0]/5 text-[#C9E2D0]'
              : 'border-[#E89A9A]/35 bg-[#E89A9A]/5 text-[#E89A9A]'
          }`}
        >
          {message.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div>
        <button
          type="submit"
          disabled={saving}
          className="px-8 py-4 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {saving ? 'Saving…' : 'Save Zone Configuration'}
        </button>
      </div>
    </form>
  );
}
