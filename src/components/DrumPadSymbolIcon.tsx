import React from 'react';
import { DrumPadSymbolId } from '../types/daw';

interface DrumPadSymbolIconProps {
  symbolId: DrumPadSymbolId;
  className?: string;
}

export const DrumPadSymbolIcon: React.FC<DrumPadSymbolIconProps> = ({
  symbolId,
  className = 'w-4 h-4',
}) => {
  const shared = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };

  switch (symbolId) {
    case 'kick':
      return (
        <svg {...shared}>
          <circle cx="12" cy="11.5" r="7.5" />
          <circle cx="12" cy="11.5" r="2.8" fill="currentColor" fillOpacity="0.28" />
          <path d="M7.5 19.5l1.8-2.2M16.5 19.5l-1.8-2.2M12 14.3v5.2" />
        </svg>
      );
    case 'snare':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="8.5" rx="7.5" ry="2.6" />
          <path d="M4.5 8.5v5.5c0 1.4 3.4 2.6 7.5 2.6s7.5-1.2 7.5-2.6V8.5" />
          <path d="M7.5 11.4v4.2M12 11.1v5.5M16.5 11.4v4.2" strokeWidth="1.35" />
          <path d="M8.5 18.8h7" strokeDasharray="1.5 1.5" />
        </svg>
      );
    case 'clap':
      return (
        <svg {...shared}>
          <path d="M7 14.5l-2.5-2.5a1.5 1.5 0 0 1 2.1-2.1l2.4 2.4" />
          <path d="M9.5 11.8l-1-4.5a1.4 1.4 0 0 1 2.7-.6l1.3 4.3" />
          <path d="M12.6 11l1.1-4.5a1.4 1.4 0 0 1 2.7.7l-1 4.4" />
          <path d="M15.4 12.2l2.1-2.7a1.4 1.4 0 0 1 2.2 1.8l-2.6 3.7c-1.5 2.2-3.7 3.8-6.4 3.8-2.2 0-3.7-1.5-3.7-4.3z" />
          <path d="M4.5 6.5l1.8 1.2M19.5 6.5l-1.8 1.2M12 3.2v1.6" strokeWidth="1.5" />
        </svg>
      );
    case 'hihat':
      return (
        <svg {...shared}>
          <path d="M12 3.5v17" />
          <ellipse cx="12" cy="10" rx="7.5" ry="1.8" fill="currentColor" fillOpacity="0.22" />
          <ellipse cx="12" cy="12" rx="7.5" ry="1.8" />
          <path d="M9 20.5h6" />
        </svg>
      );
    case 'openhat':
      return (
        <svg {...shared}>
          <path d="M12 3.5v17" />
          <ellipse cx="12" cy="8.2" rx="7.5" ry="1.8" fill="currentColor" fillOpacity="0.22" />
          <ellipse cx="12" cy="13.2" rx="7.5" ry="1.8" />
          <path d="M4 6l1.5 1M20 6l-1.5 1M4 15.5l1.5-1M20 15.5l-1.5-1" strokeWidth="1.4" />
          <path d="M9 20.5h6" />
        </svg>
      );
    case 'tom':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="7" rx="6.5" ry="2.4" />
          <path d="M5.5 7v8.5c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V7" />
          <path d="M8.5 9.8v7.6M15.5 9.8v7.6" strokeWidth="1.35" opacity="0.7" />
        </svg>
      );
    case 'crash':
      return (
        <svg {...shared}>
          <path d="M4.5 12.2l15-4.4" strokeWidth="2" />
          <ellipse cx="12" cy="10" rx="7.8" ry="1.9" transform="rotate(-16 12 10)" fill="currentColor" fillOpacity="0.18" />
          <path d="M12 10.5v10M9 20.5h6" />
          <path d="M5 6.2l1.8 1M18.2 4.5l-1 1.6" strokeWidth="1.4" />
        </svg>
      );
    case 'ride':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="10.5" rx="8.5" ry="2.3" />
          <path d="M9 9.5a3 2 0 0 1 6 0" fill="currentColor" fillOpacity="0.3" />
          <circle cx="15.5" cy="10.2" r="0.9" fill="currentColor" stroke="none" />
          <path d="M12 12.8v7.7M9 20.5h6" />
        </svg>
      );
    case 'rimshot':
      return (
        <svg {...shared}>
          <ellipse cx="12" cy="14" rx="7.5" ry="2.6" />
          <path d="M4.5 14v3.2c0 1.4 3.4 2.6 7.5 2.6s7.5-1.2 7.5-2.6V14" />
          <path d="M4.5 6.5l11.5 6.2" strokeWidth="2" />
          <path d="M16 7.5l1.5-1.5M18 10.5h2" strokeWidth="1.4" />
        </svg>
      );
    case 'shaker':
      return (
        <svg {...shared}>
          <rect
            x="8"
            y="5.5"
            width="8"
            height="13"
            rx="4"
            transform="rotate(28 12 12)"
            fill="currentColor"
            fillOpacity="0.18"
          />
          <circle cx="11.5" cy="10" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="13.5" cy="12" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="10.8" cy="13.5" r="0.8" fill="currentColor" stroke="none" />
          <path d="M5 7l1.5.5M19 16.5l-1.5-.5" strokeWidth="1.4" />
        </svg>
      );
    case 'bass808':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.4" fill="currentColor" fillOpacity="0.28" />
          <path d="M3.5 12h1.8M18.7 12h1.8M12 3.5v1.8M12 18.7v1.8" strokeWidth="1.4" />
        </svg>
      );
    case 'cowbell':
      return (
        <svg {...shared}>
          <path d="M9.5 4.5h5L17.5 18H6.5z" fill="currentColor" fillOpacity="0.18" />
          <path d="M10.5 4.5v-1.2a1.5 1.5 0 0 1 3 0v1.2" />
          <path d="M9 18v1.5M15 18v1.5" />
        </svg>
      );
    case 'fx':
      return (
        <svg {...shared}>
          <path d="M12 3.5l2.1 5.4 5.4 2.1-5.4 2.1L12 18.5l-2.1-5.4-5.4-2.1 5.4-2.1z" fill="currentColor" fillOpacity="0.2" />
          <circle cx="18.5" cy="17.5" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'empty':
      return (
        <svg {...shared} strokeWidth={1.5}>
          <circle cx="12" cy="12" r="7.5" strokeDasharray="2.5 2.5" opacity="0.65" />
          <path d="M12 9v6M9 12h6" opacity="0.85" />
        </svg>
      );
    case 'perc':
    default:
      return (
        <svg {...shared}>
          <ellipse cx="8" cy="8.5" rx="3.5" ry="1.5" />
          <path d="M4.5 8.5l.8 8.5c0 .9 1.2 1.5 2.7 1.5s2.7-.6 2.7-1.5l.8-8.5" />
          <ellipse cx="16" cy="10" rx="3.2" ry="1.4" />
          <path d="M12.8 10l.7 7c0 .8 1.1 1.4 2.5 1.4s2.5-.6 2.5-1.4l.7-7" />
        </svg>
      );
  }
};
