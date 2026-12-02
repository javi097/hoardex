import { cn } from '@/lib/utils';
import { isPresetAvatarId, type PresetAvatarId } from '../core/rewards';

export interface Props {
  avatarId: string;
  label?: string;
  className?: string;
}

const BACKGROUNDS: Record<PresetAvatarId, string> = {
  avatar_retro_pad: 'from-indigo-600 via-violet-600 to-purple-700',
  avatar_arcane_tome: 'from-amber-600 via-orange-600 to-rose-700',
  avatar_golden_vinyl: 'from-zinc-800 via-stone-700 to-amber-700',
  avatar_critical_dice: 'from-emerald-600 via-teal-600 to-cyan-700',
  avatar_vip_clapper: 'from-rose-600 via-fuchsia-600 to-indigo-700',
};

const LABELS: Record<PresetAvatarId, string> = {
  avatar_retro_pad: 'Avatar ilustrado Mando Retro',
  avatar_arcane_tome: 'Avatar ilustrado Tomo Arcano',
  avatar_golden_vinyl: 'Avatar ilustrado Vinilo Dorado',
  avatar_critical_dice: 'Avatar ilustrado Dado Crítico',
  avatar_vip_clapper: 'Avatar ilustrado Claqueta VIP',
};

/**
 * Ilustración SVG temática exclusiva para avatares desbloqueables por nivel.
 */
export function PresetAvatarIcon({ avatarId, label, className }: Props) {
  const safeId: PresetAvatarId = isPresetAvatarId(avatarId)
    ? avatarId
    : 'avatar_retro_pad';

  return (
    <span
      role="img"
      aria-label={label || LABELS[safeId]}
      className={cn(
        'flex h-full w-full items-center justify-center bg-gradient-to-br text-white',
        BACKGROUNDS[safeId],
        className
      )}
    >
      {safeId === 'avatar_retro_pad' && (
        <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="6" width="20" height="12" rx="4" fill="currentColor" fillOpacity="0.16" />
          <path d="M6 12h4M8 10v4" />
          <circle cx="15.5" cy="11" r="1" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="13" r="1" fill="currentColor" stroke="none" />
        </svg>
      )}
      {safeId === 'avatar_arcane_tome' && (
        <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" fill="currentColor" fillOpacity="0.14" />
          <path d="M12 6.5l1 2.2 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="currentColor" stroke="none" />
        </svg>
      )}
      {safeId === 'avatar_golden_vinyl' && (
        <svg viewBox="0 0 24 24" className="h-[64%] w-[64%]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9.5" fill="currentColor" fillOpacity="0.14" />
          <circle cx="12" cy="12" r="5.5" strokeOpacity="0.55" />
          <circle cx="12" cy="12" r="2.8" fill="#fbbf24" stroke="#fef3c7" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="0.8" fill="#18181b" stroke="none" />
        </svg>
      )}
      {safeId === 'avatar_critical_dice' && (
        <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12,2 21,7.2 21,16.8 12,22 3,16.8 3,7.2" fill="currentColor" fillOpacity="0.16" />
          <polygon points="12,5.5 17.5,15.5 6.5,15.5" strokeOpacity="0.7" />
          <text x="12" y="13.8" textAnchor="middle" fill="currentColor" stroke="none" fontSize="5.2" fontWeight="bold">
            20
          </text>
        </svg>
      )}
      {safeId === 'avatar_vip_clapper' && (
        <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8H4Z" fill="currentColor" fillOpacity="0.16" />
          <path d="M4 11l-.8-3a1.5 1.5 0 0 1 1.1-1.8L18 3l1.2 4.2L4 11Z" />
          <path d="M8 6.3l2 3.5M13 4.8l2 3.5" />
        </svg>
      )}
    </span>
  );
}
