import { useState } from 'react';
import { generateInitials } from '../core/profiles';
import { isPresetAvatarId } from '@/features/gamification/core/rewards';
import { PresetAvatarIcon } from '@/features/gamification/components/PresetAvatarIcon';
import { cn } from '@/lib/utils';
import { sanitizeSafeUrl } from '@/utils/securitySanitizer';

export type FramedAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface Props {
  avatarUrl?: string | null;
  displayName: string;
  username?: string;
  size?: FramedAvatarSize;
  frameId?: string | null;
  presetAvatarId?: string | null;
  className?: string;
}

const SIZE_CLASSES: Record<FramedAvatarSize, { container: string; text: string }> = {
  xs: {
    container: 'h-6 w-6',
    text: 'text-2xs',
  },
  sm: {
    container: 'h-8 w-8',
    text: 'text-xs',
  },
  md: {
    container: 'h-10 w-10',
    text: 'text-sm',
  },
  lg: {
    container: 'h-16 w-16',
    text: 'text-xl',
  },
  xl: {
    container: 'h-24 w-24',
    text: 'text-3xl',
  },
};

const SPECIAL_FRAME_CLASSES: Record<string, string> = {
  frame_amber:
    'p-[2.5px] bg-gradient-to-tr from-amber-500 via-yellow-300 to-orange-500 shadow-[0_0_12px_rgba(245,158,11,0.45)]',
  frame_cyber:
    'p-[2.5px] bg-gradient-to-tr from-cyan-400 via-fuchsia-500 to-violet-600 shadow-[0_0_14px_rgba(34,211,238,0.45)]',
  frame_emerald:
    'p-[2.5px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-green-600 shadow-[0_0_14px_rgba(16,185,129,0.45)]',
  frame_royal:
    'p-[3px] bg-gradient-to-tr from-amber-400 via-rose-500 to-purple-600 shadow-[0_0_16px_rgba(168,85,247,0.5)]',
};

/**
 * Componente único y unificado para renderizar el avatar del usuario y su marco
 * equipado de forma idéntica en todas las vistas, sin recortes ni bordes extra.
 */
export function FramedAvatar({
  avatarUrl,
  displayName,
  username,
  size = 'md',
  frameId,
  presetAvatarId,
  className,
}: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const cleanUrl = sanitizeSafeUrl(avatarUrl, {
    allowDataImage: true,
    allowBlobImage: true,
  });
  const hasPresetAvatar = isPresetAvatarId(presetAvatarId);
  const showImage = Boolean(!hasPresetAvatar && cleanUrl && failedUrl !== cleanUrl);
  const initials = generateInitials(displayName, username);
  const sizeConfig = SIZE_CLASSES[size] ?? SIZE_CLASSES.md;

  const isClassic = !frameId || frameId === 'classic' || frameId === 'frame_classic';
  const specialFrameClass = !isClassic ? (SPECIAL_FRAME_CLASSES[frameId] ?? '') : '';

  const accessibleLabel = displayName
    ? `Avatar de ${displayName}${username ? ` (@${username})` : ''}`
    : 'Avatar de usuario';

  const mediaContent = hasPresetAvatar ? (
    <PresetAvatarIcon avatarId={presetAvatarId!} label={accessibleLabel} />
  ) : showImage ? (
    <img
      key={cleanUrl}
      src={cleanUrl}
      alt={accessibleLabel}
      onError={() => setFailedUrl(cleanUrl ?? null)}
      className="h-full w-full rounded-full object-cover"
    />
  ) : (
    <span
      role="img"
      aria-label={accessibleLabel}
      className={cn(
        'flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 text-white tracking-wider',
        sizeConfig.text
      )}
    >
      {initials}
    </span>
  );

  if (!specialFrameClass) {
    return (
      <div
        data-testid="user-avatar"
        data-frame="frame_classic"
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-heading font-bold select-none',
          sizeConfig.container,
          className
        )}
      >
        {mediaContent}
      </div>
    );
  }

  return (
    <div
      data-testid="user-avatar"
      data-frame={frameId}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full font-heading font-bold select-none',
        sizeConfig.container,
        specialFrameClass,
        className
      )}
    >
      <div className="h-full w-full overflow-hidden rounded-full bg-background">
        {mediaContent}
      </div>
    </div>
  );
}
