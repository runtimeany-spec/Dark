import { useEffect, useState } from 'react';
import {
  MONETAG_ROOT_SW_PATH,
  MONETAG_SW_PATH,
  REGEX_MONETAG_DOMAIN,
  REGEX_MONETAG_ZONE,
} from '../lib/constants';
import type { MonetagConfig, MonetagSwStatus } from '../lib/types';

/**
 * Automatically registers the exact byte-for-byte Monetag service worker uploaded at
 * /assets/aistudio/sw_fabbdc05.js (served at root /sw.js for Monetag domain verification:
 * domain "5gvci.com", zoneId 12599073).
 * Deduplicates prior registrations so only ONE Monetag service worker ever runs.
 * Contains zero manual ON/OFF switches or toggle controls.
 */
export function useMonetagServiceWorker(
  config: MonetagConfig,
  isPublicGallery: boolean
): { status: MonetagSwStatus; message: string } {
  const [status, setStatus] = useState<MonetagSwStatus>('idle');
  const [message, setMessage] = useState('Initializing automatic integration…');

  const canRegister =
    isPublicGallery &&
    Boolean(config.serviceWorkerZoneId.trim()) &&
    REGEX_MONETAG_ZONE.test(config.serviceWorkerZoneId.trim()) &&
    REGEX_MONETAG_DOMAIN.test(config.domain.trim());

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      setStatus('unsupported');
      setMessage('Browser does not support service workers.');
      return;
    }

    if (!canRegister) {
      setStatus('idle');
      setMessage('Active on public gallery only.');
      return;
    }

    let cancelled = false;

    const registerOnce = async () => {
      try {
        setStatus('registering');
        setMessage('Verifying uploaded Monetag service worker…');

        // Remove any prior duplicate sub-scope registrations so only root /sw.js runs
        const existingRegs = await navigator.serviceWorker.getRegistrations();
        for (const reg of existingRegs) {
          const scriptUrl =
            reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
          if (scriptUrl.includes('sw_fabbdc05.js') || scriptUrl.includes(MONETAG_SW_PATH)) {
            await reg.unregister();
          }
        }

        // Verify the exact uploaded file is reachable before registering
        const verifyRes = await fetch(MONETAG_ROOT_SW_PATH, { cache: 'no-store' });
        if (!verifyRes.ok) {
          throw new Error(`Monetag worker file returned HTTP ${verifyRes.status}`);
        }

        const reg = await navigator.serviceWorker.register(MONETAG_ROOT_SW_PATH, {
          scope: '/',
          updateViaCache: 'none',
        });

        if (!cancelled) {
          setStatus('registered');
          setMessage(
            `Loaded ${MONETAG_ROOT_SW_PATH} (scope ${reg.scope}) · Zone ${config.serviceWorkerZoneId} · ${config.domain}`
          );
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setMessage(
            err instanceof Error
              ? err.message
              : 'Service worker registration was blocked by the browser.'
          );
        }
      }
    };

    void registerOnce();
    return () => {
      cancelled = true;
    };
  }, [canRegister, config.serviceWorkerZoneId, config.domain]);

  return { status, message };
}

export type AdPlacementKey = 'header' | 'footer' | 'desktop' | 'mobile';

interface MonetagAdSlotProps {
  placement: AdPlacementKey;
  zoneId: string;
  domain: string;
}

const PLACEMENT_META: Record<
  AdPlacementKey,
  { id: string; label: string; visibilityClass: string; heightClass: string }
> = {
  header: {
    id: 'dark-monetag-header-banner',
    label: 'Header Banner',
    visibilityClass: 'flex',
    heightClass: 'min-h-[90px]',
  },
  footer: {
    id: 'dark-monetag-footer-banner',
    label: 'Footer Banner',
    visibilityClass: 'flex',
    heightClass: 'min-h-[90px]',
  },
  desktop: {
    id: 'dark-monetag-desktop-ad',
    label: 'Desktop Ad',
    visibilityClass: 'hidden lg:flex',
    heightClass: 'min-h-[90px]',
  },
  mobile: {
    id: 'dark-monetag-mobile-ad',
    label: 'Responsive Mobile Ad',
    visibilityClass: 'flex lg:hidden',
    heightClass: 'min-h-[60px]',
  },
};

/**
 * Automatic, zero-collision ad placement container.
 * - Activates automatically when a valid real numeric Zone ID is configured.
 * - Renders nothing (0px) when no Zone ID is configured so zero fake ads or empty boxes appear.
 * - Mutually exclusive Desktop (>=1024px) and Mobile (<1024px) slots guarantee zero overlap.
 * - Never placed over navigation, main artwork, or the Bitcoin QR payment section.
 */
export function MonetagAdSlot({ placement, zoneId, domain }: MonetagAdSlotProps) {
  const cleanZone = zoneId.trim();
  const cleanDomain = domain.trim();
  const ready =
    cleanZone.length > 0 &&
    REGEX_MONETAG_ZONE.test(cleanZone) &&
    REGEX_MONETAG_DOMAIN.test(cleanDomain);

  if (!ready) {
    return null;
  }

  const meta = PLACEMENT_META[placement];

  return (
    <aside
      aria-label={`${meta.label} advertisement`}
      data-monetag-placement={placement}
      className={`w-full justify-center px-5 sm:px-8 py-6 bg-black ${meta.visibilityClass}`}
    >
      <div className="w-full max-w-4xl border gold-hairline-subtle bg-[#060606] px-4 py-3 flex flex-col items-center justify-center gap-1.5">
        <span className="text-[10px] tracking-[0.2em] uppercase text-[#857E70]">
          Advertisement · {meta.label}
        </span>
        <div
          id={meta.id}
          data-zone-id={cleanZone}
          data-domain={cleanDomain}
          className={`w-full ${meta.heightClass} flex items-center justify-center text-[11px] font-mono text-[#857E70]`}
        />
      </div>
    </aside>
  );
}
