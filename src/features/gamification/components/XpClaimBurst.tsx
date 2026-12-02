import type { CSSProperties } from 'react';

interface Props {
  xpAmount: number;
  burstKey: number;
}

const SPARKLES = [
  { x: '-44px', y: '-36px', delay: '0ms', size: 'h-2 w-2' },
  { x: '46px', y: '-32px', delay: '40ms', size: 'h-2.5 w-2.5' },
  { x: '-62px', y: '-6px', delay: '60ms', size: 'h-1.5 w-1.5' },
  { x: '64px', y: '-8px', delay: '80ms', size: 'h-2 w-2' },
  { x: '-28px', y: '-54px', delay: '20ms', size: 'h-1.5 w-1.5' },
  { x: '28px', y: '-56px', delay: '50ms', size: 'h-2 w-2' },
  { x: '-16px', y: '26px', delay: '90ms', size: 'h-1.5 w-1.5' },
  { x: '18px', y: '28px', delay: '70ms', size: 'h-2 w-2' },
];

/**
 * Destello ligero de partículas doradas en CSS puro al reclamar XP.
 */
export function XpClaimBurst({ xpAmount, burstKey }: Props) {
  if (burstKey <= 0 || xpAmount <= 0) {
    return null;
  }

  return (
    <div
      key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible flex items-center justify-center z-20"
    >
      {SPARKLES.map((sp, idx) => (
        <span
          key={idx}
          style={
            {
              '--sparkle-x': sp.x,
              '--sparkle-y': sp.y,
              animationDelay: sp.delay,
            } as CSSProperties
          }
          className={`absolute left-1/2 top-1/2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)] animate-hoardex-sparkle ${sp.size}`}
        />
      ))}
      <span className="animate-hoardex-xp-float rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 px-3 py-1 font-mono text-xs font-extrabold text-zinc-950 shadow-md">
        +{xpAmount} XP
      </span>
    </div>
  );
}
