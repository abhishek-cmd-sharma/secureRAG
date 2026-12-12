import React from 'react';

export function AstrixLogo({ size = 'md', rounded = 'rounded-xl', animated = false, className = '' }) {
  const sizes = {
    xs: 'w-6 h-6',
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-12 h-12',
    xl: 'w-14 h-14'
  };

  const iconSizes = {
    xs: 'w-4 h-4',
    sm: 'w-4.5 h-4.5',
    md: 'w-5 h-5',
    lg: 'w-7 h-7',
    xl: 'w-8 h-8'
  };

  return (
    <div
      className={`${sizes[size] || sizes.md} ${rounded} bg-gradient-to-br from-[#4385FF] via-[#676CFF] to-[#8957FF] text-white flex items-center justify-center shrink-0 border border-white/20 shadow-[0_0_16px_rgba(67,133,255,0.28)] ${
        animated ? 'aurora-orb-core' : ''
      } ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={iconSizes[size] || iconSizes.md}
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Subtle orbital ring */}
        <ellipse
          cx="12"
          cy="12"
          rx="9.2"
          ry="4.2"
          transform="rotate(-32 12 12)"
          stroke="white"
          strokeOpacity="0.6"
          strokeWidth="1.35"
        />
        {/* Four-point geometric intelligence star */}
        <path
          d="M12 3.2L13.75 9.65L20.2 11.4L13.75 13.15L12 19.6L10.25 13.15L3.8 11.4L10.25 9.65L12 3.2Z"
          fill="white"
          fillOpacity="0.98"
        />
        <circle cx="12" cy="11.4" r="1.45" fill="#080B16" />
      </svg>
    </div>
  );
}

export function AstrixWordmark({ subtitle = 'AI ASSISTANT', compact = false }) {
  return (
    <div className="min-w-0 leading-none">
      <div className="flex items-baseline gap-1">
        <span className="text-sm font-bold tracking-[0.06em] text-[#0F172A] dark:text-[#F5F7FF]">
          ASTRIX
        </span>
        <span className="text-[10px] font-semibold tracking-wider text-[#4385FF] dark:text-[#26D9E8]">
          AI
        </span>
      </div>
      {!compact && subtitle && (
        <span className="block mt-1 text-[9.5px] font-medium tracking-[0.16em] text-[#64748B] dark:text-[#68758F] uppercase truncate">
          {subtitle}
        </span>
      )}
    </div>
  );
}
