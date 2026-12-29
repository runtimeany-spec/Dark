import { Crown, Maximize2, Minus, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ARTWORK_IMAGE_PATH, ARTWORK_TITLE } from '../lib/constants';

export function ArtworkViewer() {
  const [imageError, setImageError] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!inspectOpen) {
      setZoom(1);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [inspectOpen]);

  return (
    <>
      <div
        className="relative w-full max-w-[1220px] mx-auto select-none group"
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Subtle ambient golden luminescence behind the masterpiece */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-8 sm:-inset-16 bg-[radial-gradient(ellipse_60%_50%_at_50%_45%,rgba(212,175,55,0.14),transparent_72%)]"
        />

        {/* Exhibition frame */}
        <div className="relative overflow-hidden bg-black aspect-[16/9] border-y sm:border gold-hairline">
          {imageError ? (
            <div className="w-full h-full flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,rgba(212,175,55,0.16),#000000_72%)] px-6 text-center">
              <Crown className="w-14 h-14 text-[#D4AF37] mb-5" />
              <p className="font-display text-2xl sm:text-4xl tracking-[0.18em] text-[#F5F3EE]">
                {ARTWORK_TITLE}
              </p>
              <p className="mt-3 text-xs tracking-[0.18em] text-[#B8AF9E] uppercase">
                Exhibition Master Preview Unavailable
              </p>
            </div>
          ) : (
            <img
              src={ARTWORK_IMAGE_PATH}
              alt="THE DARK KING — monumental dark sovereign seated on an obsidian and gold throne before a colossal golden moon surrounded by glowing Bitcoin energy symbols"
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setImageError(true)}
              className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.015]"
            />
          )}

          {/* Measured scrim dissolving edges into pure black */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/45 via-transparent to-black/45"
          />

          {/* Protective click-to-inspect loupe affordance */}
          {!imageError && (
            <button
              type="button"
              onClick={() => setInspectOpen(true)}
              aria-label="Inspect THE DARK KING in full screen"
              className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 inline-flex items-center gap-2 px-4 py-2.5 bg-black/75 backdrop-blur-sm border gold-hairline text-[#F5F3EE] text-xs tracking-[0.12em] uppercase hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Inspect</span>
            </button>
          )}
        </div>
      </div>

      {/* Full-Screen Exhibition Inspection Modal */}
      {inspectOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="THE DARK KING inspection view"
          className="fixed inset-0 z-50 bg-black/97 backdrop-blur-md flex flex-col"
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="flex items-center justify-between gap-4 px-5 sm:px-8 h-16 border-b gold-hairline-subtle shrink-0">
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base tracking-[0.22em] text-[#F5F3EE] truncate">
                {ARTWORK_TITLE}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                disabled={zoom <= 1}
                aria-label="Zoom out"
                className="w-10 h-10 inline-flex items-center justify-center border border-white/15 text-[#F5F3EE] hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs tabular-nums text-[#B8AF9E] w-12 text-center">
                {zoom.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                disabled={zoom >= 2.5}
                aria-label="Zoom in"
                className="w-10 h-10 inline-flex items-center justify-center border border-white/15 text-[#F5F3EE] hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setInspectOpen(false)}
                aria-label="Close inspection view"
                className="ml-2 w-10 h-10 inline-flex items-center justify-center border gold-hairline text-[#F5F3EE] hover:bg-[#D4AF37] hover:text-black transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto flex items-center justify-center p-4 sm:p-8 select-none">
            <img
              src={ARTWORK_IMAGE_PATH}
              alt="THE DARK KING full-screen exhibition study"
              referrerPolicy="no-referrer"
              draggable={false}
              style={{ transform: `scale(${zoom})` }}
              className="max-w-full max-h-[80vh] object-contain transition-transform duration-200 origin-center border gold-hairline-subtle"
            />
          </div>

          <div className="px-5 sm:px-8 py-3 border-t border-white/10 text-center shrink-0">
            <p className="text-xs text-[#857E70]">
              Exhibition preview only · Original archival master file is released exclusively after manual Bitcoin verification.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
