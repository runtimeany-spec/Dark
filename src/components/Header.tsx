import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { BRAND_NAME } from '../lib/constants';

interface HeaderProps {
  activeView: 'gallery' | 'admin';
  onNavigateGallery: (sectionId?: string) => void;
  onNavigateAdmin: () => void;
  onOpenPayment: () => void;
}

export function Header({
  activeView,
  onNavigateGallery,
  onNavigateAdmin,
  onOpenPayment,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleGalleryNav = (sectionId?: string) => {
    setMobileOpen(false);
    onNavigateGallery(sectionId);
  };

  const handleAdminNav = () => {
    setMobileOpen(false);
    onNavigateAdmin();
  };

  const handleAcquire = () => {
    setMobileOpen(false);
    onOpenPayment();
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-black/90 backdrop-blur-md border-b gold-hairline-subtle">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => handleGalleryNav()}
          className="font-display text-lg font-semibold tracking-[0.32em] text-[#F5F3EE] hover:text-[#D4AF37] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {BRAND_NAME}
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8 text-sm text-[#B8AF9E]">
          <button
            type="button"
            onClick={() => handleGalleryNav('masterpiece')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b pb-0.5 ${
              activeView === 'gallery'
                ? 'text-[#F5F3EE] border-transparent hover:border-[#D4AF37]'
                : 'border-transparent hover:text-[#F5F3EE] hover:border-[#D4AF37]'
            }`}
          >
            Masterpiece
          </button>
          <button
            type="button"
            onClick={() => handleGalleryNav('provenance')}
            className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b border-transparent hover:border-[#D4AF37] pb-0.5"
          >
            Provenance
          </button>
          <button
            type="button"
            onClick={() => handleGalleryNav('acquisition')}
            className="hover:text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b border-transparent hover:border-[#D4AF37] pb-0.5"
          >
            Acquisition
          </button>
          <button
            type="button"
            onClick={handleAdminNav}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b pb-0.5 ${
              activeView === 'admin'
                ? 'text-[#D4AF37] border-[#D4AF37]'
                : 'border-transparent hover:text-[#F5F3EE] hover:border-[#D4AF37]'
            }`}
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleAcquire}
            className="hidden md:inline-flex items-center justify-center px-5 py-2.5 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#E9CB63] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Acquire
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 text-[#F5F3EE] hover:text-[#D4AF37] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Sheet */}
      {mobileOpen && (
        <div className="md:hidden bg-[#060606] border-t gold-hairline-subtle px-5 py-5">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => handleGalleryNav('masterpiece')}
              className="w-full text-left py-3 text-sm text-[#F5F3EE] hover:text-[#D4AF37] transition-colors border-b border-white/5"
            >
              Masterpiece
            </button>
            <button
              type="button"
              onClick={() => handleGalleryNav('provenance')}
              className="w-full text-left py-3 text-sm text-[#F5F3EE] hover:text-[#D4AF37] transition-colors border-b border-white/5"
            >
              Provenance
            </button>
            <button
              type="button"
              onClick={() => handleGalleryNav('acquisition')}
              className="w-full text-left py-3 text-sm text-[#F5F3EE] hover:text-[#D4AF37] transition-colors border-b border-white/5"
            >
              Acquisition
            </button>
            <button
              type="button"
              onClick={handleAdminNav}
              className={`w-full text-left py-3 text-sm transition-colors border-b border-white/5 ${
                activeView === 'admin' ? 'text-[#D4AF37]' : 'text-[#F5F3EE] hover:text-[#D4AF37]'
              }`}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={handleAcquire}
              className="mt-4 w-full py-3.5 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.16em] uppercase hover:bg-[#E9CB63] transition-colors"
            >
              Acquire with Bitcoin
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
