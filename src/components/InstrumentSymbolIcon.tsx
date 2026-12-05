import React from 'react';
import { InstrumentSymbolId } from '../types/daw';

interface InstrumentSymbolIconProps {
  symbolId: InstrumentSymbolId;
  className?: string;
}

export const InstrumentSymbolIcon: React.FC<InstrumentSymbolIconProps> = ({
  symbolId,
  className = 'w-4 h-4',
}) => {
  const shared = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2.15,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };

  switch (symbolId) {
    case 'piano':
      return (
        <svg {...shared}>
          <rect x="3" y="4.5" width="18" height="15" rx="2" fill="currentColor" fillOpacity="0.14" />
          <path d="M9 4.5v15M15 4.5v15" strokeWidth="1.5" />
          <rect x="7.1" y="4.5" width="3.3" height="9" rx="0.6" fill="currentColor" stroke="none" />
          <rect x="13.6" y="4.5" width="3.3" height="9" rx="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'synth':
      return (
        <svg {...shared}>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="M6.5 14l2.5-5v5l3-5v5l2.5-5v5h3" />
        </svg>
      );
    case 'bass':
      return (
        <svg {...shared}>
          <path d="M6.5 8.5a4.5 4.5 0 1 1 5.5 6.8c-2 1.4-4 2.5-6 3.7" />
          <circle cx="16.5" cy="9" r="1" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="13" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'guitar':
      return (
        <svg {...shared}>
          <path d="M19.5 4.5l-4.5 4.5" />
          <path d="M14.2 8.2a3.2 3.2 0 0 0-4.4.8l-.8 1.2a4.4 4.4 0 0 0-5.1 5.6 4.4 4.4 0 0 0 5.6 3.9 4.4 4.4 0 0 0 4.3-4.3l1.2-.8a3.2 3.2 0 0 0 .8-4.4z" />
          <circle cx="9.2" cy="14.8" r="1.4" />
        </svg>
      );
    case 'strings':
      return (
        <svg {...shared}>
          <path d="M16 4l4 4" />
          <path d="M17.5 6.5L13 11" />
          <path d="M14 10c1.8 1.8 1.4 4.6-.4 6.4l-.8.8a4.2 4.2 0 0 1-5.9 0 4.2 4.2 0 0 1 0-5.9l.8-.8C9.5 8.6 12.2 8.2 14 10z" />
          <path d="M4.5 19.5l12-12" strokeWidth="1.4" />
        </svg>
      );
    case 'brass':
      return (
        <svg {...shared}>
          <path d="M4 13h7.5l6.5-5v8l-6.5-5H4z" />
          <path d="M7.5 13v3.5a2.5 2.5 0 0 0 5 0V13" />
          <path d="M20 7v10" />
        </svg>
      );
    case 'woodwind':
      return (
        <svg {...shared}>
          <path d="M3.5 16.5L18.5 5.5l2 2.2-15 11z" />
          <circle cx="9.5" cy="13.5" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="12.5" cy="11.3" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="9.1" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'drums':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="8.5" rx="7" ry="2.8" />
          <path d="M5 8.5v7c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-7" />
          <path d="M7 11.8l2 4.5M17 11.8l-2 4.5M12 11.3v7" strokeWidth="1.4" />
        </svg>
      );
    case 'percussion':
      return (
        <svg {...shared}>
          <ellipse cx="14.5" cy="8.5" rx="4" ry="4.5" transform="rotate(35 14.5 8.5)" />
          <path d="M11 12.5L5.5 18.5" strokeWidth="2.2" />
          <path d="M14 5.5l2.5 2.5M12.5 7.5l2.5 2.5" strokeWidth="1.2" />
        </svg>
      );
    case 'pad':
      return (
        <svg {...shared}>
          <path d="M3.5 13.5c2.2-4 4.8-4 7 0s4.8 4 7 0 2.5-3 3-3" />
          <path d="M3.5 9.5c2.2-3 4.8-3 7 0s4.8 3 7 0 2.5-2 3-2" opacity="0.55" />
          <path d="M3.5 17.5c2.2-2.5 4.8-2.5 7 0s4.8 2.5 7 0 2.5-1.5 3-1.5" opacity="0.45" />
        </svg>
      );
    case 'vocal':
      return (
        <svg {...shared}>
          <rect x="9" y="3.5" width="6" height="10" rx="3" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
          <path d="M12 18v3M8.5 21h7" />
        </svg>
      );
    case 'organ':
      return (
        <svg {...shared}>
          <path d="M5 17V7M8.5 17V4.5M12 17V6M15.5 17V4.5M19 17V7" />
          <path d="M3.5 17h17M4 20h16" />
        </svg>
      );
    case 'pluck':
      return (
        <svg {...shared}>
          <path d="M6 4v16h12" />
          <path d="M6 5c4 0 8.5 3 12 9" />
          <path d="M9.5 6.5v13.5M13 9v11M16.5 13v7" strokeWidth="1.3" />
        </svg>
      );
    case 'sampler':
      return (
        <svg {...shared}>
          <path d="M3.5 12h2l2-5.5 2.5 11 2.5-8 2.5 5 2-2.5h3.5" />
        </svg>
      );
    case 'electric_guitar':
      return (
        <svg {...shared}>
          <path d="M19.5 4.5l-5 5" />
          <path d="M13 8.5l2.5 2.5-2.2 3.2 2.2 1.8-3.8 4.2-4.8-1.4-2.4-4.2 3.4-2.1 1.4-3.8z" />
          <path d="M8.5 14l2.5 2.5" strokeWidth="1.4" />
        </svg>
      );
    case 'sax':
      return (
        <svg {...shared}>
          <path d="M8 4.5h3l1.5 10.5a3 3 0 0 0 6 0v-2h-2.5" />
          <circle cx="10.8" cy="8.5" r="0.7" fill="currentColor" stroke="none" />
          <circle cx="11.3" cy="11.5" r="0.7" fill="currentColor" stroke="none" />
          <path d="M16 11.5h3.5" />
        </svg>
      );
    case 'sub808':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 4v2M12 18v2M4 12h2M18 12h2" strokeWidth="1.3" opacity="0.6" />
        </svg>
      );
    case 'arp':
      return (
        <svg {...shared}>
          <path d="M4 17h4v-4h4V9h4V5h4" />
          <circle cx="6" cy="17" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="10" cy="13" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="14" cy="9" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="18" cy="5" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...shared}>
          <path d="M12 4a5.5 5.5 0 0 0-5.5 5.5c0 4.5-2 6-2 6h15s-2-1.5-2-6A5.5 5.5 0 0 0 12 4z" />
          <path d="M10.2 18a2 2 0 0 0 3.6 0" />
        </svg>
      );
    case 'choir':
      return (
        <svg {...shared}>
          <circle cx="12" cy="7" r="2.3" />
          <circle cx="6.5" cy="9.5" r="1.8" opacity="0.75" />
          <circle cx="17.5" cy="9.5" r="1.8" opacity="0.75" />
          <path d="M8.5 18.5c0-2.4 1.6-4 3.5-4s3.5 1.6 3.5 4" />
          <path d="M3.8 18.5c0-1.8 1.2-3 2.7-3M17.5 15.5c1.5 0 2.7 1.2 2.7 3" opacity="0.75" />
        </svg>
      );
    case 'harp':
      return (
        <svg {...shared}>
          <path d="M6.5 4.5v15h11.5" />
          <path d="M6.5 4.5c3.5 0 5.5 4 8.5 4 1.8 0 3-.8 3-.8L15.5 19.5" />
          <path d="M9.5 6.5v13M12.5 8v11.5" strokeWidth="1.3" />
        </svg>
      );
    case 'loop':
      return (
        <svg {...shared}>
          <path d="M17 4.5l3 3-3 3" />
          <path d="M4 11V9.5a2 2 0 0 1 2-2h14" />
          <path d="M7 19.5l-3-3 3-3" />
          <path d="M20 13v1.5a2 2 0 0 1-2 2H4" />
        </svg>
      );
    case 'bus':
      return (
        <svg {...shared}>
          <path d="M4 7h4l3 5-3 5H4" />
          <path d="M11 12h9" />
          <path d="M17 9l3 3-3 3" />
        </svg>
      );
    case 'fx':
    default:
      return (
        <svg {...shared}>
          <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="1.4" opacity="0.65" />
          <circle cx="9" cy="7" r="2" fill="currentColor" />
          <circle cx="15" cy="12" r="2" fill="currentColor" />
          <circle cx="10" cy="17" r="2" fill="currentColor" />
        </svg>
      );
  }
};
