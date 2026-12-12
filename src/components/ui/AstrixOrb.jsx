import React from 'react';

/**
 * AstrixOrb — Persistent signature AI orb for ASTRIX AI.
 * Supports real application states:
 * - 'idle': calm breathing glow and gentle orbital rotation
 * - 'typing': user is typing; slightly brighter glow & gentle pulse
 * - 'thinking': AI is generating/running; active orbital rotation & energy pulse
 */
export function AstrixOrb({ size = 'lg', state = 'idle', active = false, className = '' }) {
  const effectiveState = active ? 'thinking' : state;

  const dims =
    size === 'sm'
      ? 'w-14 h-14'
      : size === 'md'
        ? 'w-20 h-20'
        : size === 'xl'
          ? 'w-44 h-44 sm:w-56 sm:h-56 lg:w-72 lg:h-72'
          : 'w-24 h-24 sm:w-28 sm:h-28';

  const starSize =
    size === 'sm'
      ? 'w-6 h-6'
      : size === 'md'
        ? 'w-8 h-8'
        : size === 'xl'
          ? 'w-16 h-16 sm:w-20 sm:h-20 lg:w-24 lg:h-24'
          : 'w-10 h-10 sm:w-11 sm:h-11';

  const stateClass =
    effectiveState === 'thinking'
      ? 'astrix-orb-thinking'
      : effectiveState === 'typing'
        ? 'astrix-orb-typing'
        : '';

  const coreShadow =
    effectiveState === 'thinking'
      ? 'shadow-[0_0_46px_rgba(38,217,232,0.58)] brightness-110'
      : effectiveState === 'typing'
        ? 'shadow-[0_0_38px_rgba(67,133,255,0.52)] brightness-105'
        : 'shadow-[0_0_30px_rgba(67,133,255,0.42)]';

  return (
    <div
      data-orb-state={effectiveState}
      className={`relative inline-flex items-center justify-center select-none transition-all duration-500 ${dims} ${stateClass} ${className}`}
      aria-hidden="true"
    >
      {/* Soft Aurora Ambient Halo */}
      <div
        className="absolute -inset-4 rounded-full aurora-ambient pointer-events-none blur-2xl"
        style={{
          background:
            effectiveState === 'thinking'
              ? 'radial-gradient(circle at 35% 35%, rgba(38,217,232,0.5), rgba(67,133,255,0.42) 45%, rgba(137,87,255,0.38) 78%, transparent 100%)'
              : 'radial-gradient(circle at 35% 35%, rgba(67,133,255,0.42), rgba(137,87,255,0.32) 50%, rgba(38,217,232,0.22) 80%, transparent 100%)'
        }}
      />

      {/* Outer Thin Orbital Ring 1 */}
      <div
        className="absolute inset-0 rounded-full aurora-orb-ring pointer-events-none"
        style={{
          background:
            'conic-gradient(from 0deg, rgba(67,133,255,0.85), rgba(137,87,255,0.85), rgba(38,217,232,0.85), rgba(67,133,255,0.12), rgba(67,133,255,0.85))',
          padding: '1.5px',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude'
        }}
      />

      {/* Middle Counter-Rotating Orbital Ring 2 */}
      <div
        className="absolute inset-2 rounded-full aurora-orb-ring-reverse pointer-events-none opacity-75"
        style={{
          background:
            'conic-gradient(from 180deg, rgba(38,217,232,0.78), rgba(67,133,255,0.12), rgba(137,87,255,0.78), rgba(38,217,232,0.78))',
          padding: '1px',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude'
        }}
      />

      {/* Inner Subtle Orbital Ring 3 */}
      <div
        className="absolute inset-4 rounded-full aurora-orb-ring pointer-events-none opacity-45"
        style={{
          background:
            'conic-gradient(from 90deg, rgba(137,87,255,0.65), transparent 45%, rgba(38,217,232,0.65), transparent 90%)',
          padding: '1px',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude'
        }}
      />

      {/* Breathing Glowing Core */}
      <div
        className={`relative w-[68%] h-[68%] rounded-full aurora-orb-core flex items-center justify-center border border-white/25 transition-all duration-500 ${coreShadow}`}
        style={{
          background:
            'radial-gradient(circle at 30% 25%, #26D9E8 0%, #4385FF 42%, #8957FF 85%, #1E1B4B 100%)'
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" className={starSize} xmlns="http://www.w3.org/2000/svg">
          <ellipse
            cx="12"
            cy="12"
            rx="9"
            ry="4"
            transform="rotate(-30 12 12)"
            stroke="white"
            strokeOpacity="0.7"
            strokeWidth="1.25"
          />
          <path
            d="M12 3.5L13.65 9.75L19.9 11.4L13.65 13.05L12 19.3L10.35 13.05L4.1 11.4L10.35 9.75L12 3.5Z"
            fill="white"
          />
          <circle cx="12" cy="11.4" r="1.3" fill="#080B16" />
        </svg>
      </div>
    </div>
  );
}
