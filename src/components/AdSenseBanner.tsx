/**
 * AbleMini Pi Audio OS - Non-Intrusive Google AdSense Banner Component
 * Fixed, elegant, non-overlapping placement that preserves DAW timeline workflow.
 */

import React, { useState, useEffect } from 'react';
import { X, Sparkles, ExternalLink } from 'lucide-react';

interface AdSenseBannerProps {
  slotId?: string;
  className?: string;
}

export const AdSenseBanner: React.FC<AdSenseBannerProps> = ({
  slotId = '1234567890',
  className = '',
}) => {
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && (window as any).adsbygoogle) {
        ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
      }
    } catch {
      // AdSense script will initialize on load
    }
  }, []);

  if (isDismissed) return null;

  return (
    <div
      className={`bg-[#141816] border border-[#232c27] rounded-md p-2 text-xs select-none relative shadow-sm shrink-0 ${className}`}
    >
      <div className="flex items-center justify-between pb-1.5 border-b border-[#1f2723] mb-1.5 text-[9px] font-mono text-[#6c7d74]">
        <span className="flex items-center gap-1 text-[#57d99f] uppercase tracking-wider font-bold">
          <Sparkles className="w-2.5 h-2.5" />
          Sponsor / Studio Partner
        </span>
        <button
          onClick={() => setIsDismissed(true)}
          className="text-[#6c7d74] hover:text-[#cfdad4] p-0.5 rounded transition-colors"
          title="Dismiss banner"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* AdSense ins container (strictly height-bounded so it never expands sidebar or breaks h-screen flex layout) */}
      <div className="bg-[#0f1211] rounded p-2 text-center border border-[#1b221e] flex flex-col items-center justify-center h-[56px] max-h-[56px] overflow-hidden">
        <ins
          className="adsbygoogle"
          style={{ display: 'block', width: '100%', height: '32px', maxHeight: '32px', overflow: 'hidden' }}
          data-ad-client="ca-pub-7281940284729103"
          data-ad-slot={slotId}
        />
        <div className="flex items-center justify-between w-full text-[9px] text-[#7e8f86]">
          <span className="font-semibold text-[#cfdad4] truncate">
            Pro Audio Workstation Engine
          </span>
          <span className="text-[8px] font-mono px-1 rounded bg-[#1e2621] text-[#57d99f]">
            Verified
          </span>
        </div>
      </div>
    </div>
  );
};
