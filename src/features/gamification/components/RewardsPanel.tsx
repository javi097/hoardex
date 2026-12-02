import { Check, Crown, Lock, Sparkles, Tag, UserCheck } from 'lucide-react';
import { FramedAvatar } from '@/features/users/components/FramedAvatar';
import { getRewardsWithStatus } from '../core/rewards';
import type { RewardCategory, RewardUnlockStatus } from '@/interfaces/gamification.interface';
import { cn } from '@/lib/utils';

export interface Props {
  totalXp: number;
  equippedFrameId: string;
  equippedTitleId: string;
  equippedPresetAvatarId: string | null;
  displayName: string;
  avatarUrl?: string | null;
  onEquipFrame: (frameId: string) => void;
  onEquipTitle: (titleId: string) => void;
  onEquipPresetAvatar: (avatarId: string | null) => void;
}

const SECTION_META: Record<
  RewardCategory,
  { title: string; subtitle: string }
> = {
  frame: {
    title: 'Marcos de Avatar',
    subtitle: 'Anillos luminosos para destacar tu foto de coleccionista en toda la app.',
  },
  avatar: {
    title: 'Avatares Ilustrados',
    subtitle: 'Emblemas temáticos exclusivos que puedes usar como avatar alternativo.',
  },
  title: {
    title: 'Títulos de Perfil',
    subtitle: 'Insignias honoríficas visibles junto a tu nivel de coleccionista.',
  },
};

export function RewardsPanel({
  totalXp,
  equippedFrameId,
  equippedTitleId,
  equippedPresetAvatarId,
  displayName,
  avatarUrl,
  onEquipFrame,
  onEquipTitle,
  onEquipPresetAvatar,
}: Props) {
  const allStatuses = getRewardsWithStatus(totalXp, {
    frameId: equippedFrameId,
    titleId: equippedTitleId,
    presetAvatarId: equippedPresetAvatarId,
  });

  const unlockedCount = allStatuses.filter((s) => s.isUnlocked).length;

  const grouped: Record<RewardCategory, RewardUnlockStatus[]> = {
    frame: allStatuses.filter((s) => s.reward.category === 'frame'),
    avatar: allStatuses.filter((s) => s.reward.category === 'avatar'),
    title: allStatuses.filter((s) => s.reward.category === 'title'),
  };

  const renderAction = (item: RewardUnlockStatus) => {
    const { reward, isUnlocked, isEquipped } = item;

    if (!isUnlocked) {
      return (
        <button
          type="button"
          disabled
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-border/60 bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground cursor-not-allowed"
        >
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Requiere Nivel {reward.requiredLevel}</span>
        </button>
      );
    }

    if (reward.category === 'avatar' && isEquipped) {
      return (
        <button
          type="button"
          onClick={() => onEquipPresetAvatar(null)}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Equipado · Quitar</span>
        </button>
      );
    }

    if (isEquipped) {
      return (
        <button
          type="button"
          disabled
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-default"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Equipado</span>
        </button>
      );
    }

    const handleEquip = () => {
      if (reward.category === 'frame') onEquipFrame(reward.id);
      else if (reward.category === 'avatar') onEquipPresetAvatar(reward.id);
      else onEquipTitle(reward.id);
    };

    return (
      <button
        type="button"
        onClick={handleEquip}
        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-primary dark:text-primary-foreground dark:hover:opacity-90 px-3 py-2 text-xs font-semibold transition-all active:scale-[0.98] cursor-pointer"
      >
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Equipar</span>
      </button>
    );
  };

  const renderSection = (category: RewardCategory) => {
    const meta = SECTION_META[category];
    const items = grouped[category];

    return (
      <div key={category} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="font-heading text-lg font-bold text-foreground">
              {meta.title}
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              {meta.subtitle}
            </p>
          </div>
          {category === 'avatar' && equippedPresetAvatarId && (
            <button
              type="button"
              onClick={() => onEquipPresetAvatar(null)}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted transition-colors cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Usar mi foto / iniciales</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const { reward, isUnlocked, isEquipped } = item;

            return (
              <article
                key={reward.id}
                className={cn(
                  'flex flex-col justify-between rounded-2xl border p-4 transition-all',
                  isEquipped
                    ? 'border-amber-500/60 bg-amber-500/5 shadow-sm'
                    : isUnlocked
                      ? 'border-zinc-200/90 dark:border-border/80 bg-white dark:bg-card shadow-xs hover:shadow-md'
                      : 'border-zinc-200/70 dark:border-border/50 bg-zinc-50/70 dark:bg-card/50 opacity-80'
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border',
                        isUnlocked
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
                          : 'bg-zinc-200/70 text-zinc-700 dark:bg-muted dark:text-muted-foreground border-border/60'
                      )}
                    >
                      {isUnlocked
                        ? 'Desbloqueado'
                        : `Nv. ${reward.requiredLevel} · ${reward.requiredXp} XP`}
                    </span>

                    {reward.requiredLevel >= 5 && (
                      <Crown
                        className="h-4 w-4 text-amber-500 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  {/* Vista previa */}
                  <div className="flex items-center gap-3.5">
                    {category === 'frame' && (
                      <FramedAvatar
                        avatarUrl={avatarUrl}
                        displayName={displayName}
                        presetAvatarId={equippedPresetAvatarId}
                        frameId={reward.id}
                        size="lg"
                        className="h-14 w-14 shrink-0"
                      />
                    )}
                    {category === 'avatar' && (
                      <FramedAvatar
                        displayName={reward.name}
                        presetAvatarId={reward.id}
                        frameId={equippedFrameId}
                        size="lg"
                        className="h-14 w-14 shrink-0"
                      />
                    )}
                    {category === 'title' && (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
                        <Tag className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h4 className="font-heading text-sm font-bold text-foreground truncate">
                        {reward.name}
                      </h4>
                      <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                        {reward.description}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-border/50">
                  {renderAction(item)}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border/60">
        <div>
          <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
            Recompensas de Coleccionista
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Se desbloquean automáticamente al subir de nivel sin gastar ni restar tu XP acumulada.
          </p>
        </div>
        <span className="self-start sm:self-auto rounded-full border border-border/70 bg-card px-3 py-1 text-xs font-mono font-semibold text-foreground">
          {unlockedCount} / {allStatuses.length} desbloqueadas
        </span>
      </div>

      {(['frame', 'avatar', 'title'] as RewardCategory[]).map(renderSection)}
    </div>
  );
}
