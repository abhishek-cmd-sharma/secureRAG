import React from 'react';
import { AstrixOrb } from '../ui/AstrixOrb';

/**
 * AstrixConversationBackground — Persistent non-interactive Astrix AI orb
 * rendered behind the active conversation area.
 * Responds to real chat state ('idle' | 'typing' | 'thinking') with smooth
 * opacity and animation transitions while keeping messages readable.
 */
export function AstrixConversationBackground({ orbState = 'idle' }) {
  const opacityClass =
    orbState === 'thinking'
      ? 'opacity-[0.30] dark:opacity-[0.36] scale-105'
      : orbState === 'typing'
        ? 'opacity-[0.18] dark:opacity-[0.22] scale-[1.02]'
        : 'opacity-[0.11] dark:opacity-[0.15] scale-100';

  return (
    <div
      className="pointer-events-none select-none absolute inset-0 overflow-hidden flex items-center justify-center"
      aria-hidden="true"
    >
      {/* Subtle radial backdrop glow */}
      <div
        className={`hidden dark:block absolute w-[420px] h-[420px] sm:w-[540px] sm:h-[540px] rounded-full blur-3xl transition-opacity duration-500 ${
          orbState === 'thinking' ? 'opacity-70' : orbState === 'typing' ? 'opacity-45' : 'opacity-30'
        }`}
        style={{
          background:
            'radial-gradient(circle at center, rgba(67,133,255,0.16) 0%, rgba(137,87,255,0.12) 45%, rgba(38,217,232,0.06) 72%, transparent 100%)'
        }}
      />

      {/* Persistent Responsive Astrix Orb */}
      <div className={`transition-all duration-500 blur-[0.5px] ${opacityClass}`}>
        <AstrixOrb size="xl" state={orbState} />
      </div>
    </div>
  );
}
