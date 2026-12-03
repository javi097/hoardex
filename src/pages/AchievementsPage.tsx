import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
} from 'react';
import { toast } from 'sonner';
import {
  Trophy,
  Sparkles,
  Flame,
  Award,
  Layers,
  CheckCircle2,
  MessageSquareText,
  Zap,
  BarChart3,
  History,
  Target,
  Gift,
  type LucideProps,
} from 'lucide-react';
import { Header } from '@/components/custom/Header';
import { BackToCollectionsLink } from '@/components/custom/BackToCollectionsLink';
import { Button } from '@/components/ui/button';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { useCollectionsStore } from '@/features/collections/store/collections.store';
import { useItemsStore } from '@/features/items/store/items.store';
import { useProfileStore } from '@/features/users/store/profile.store';
import { calculateLevelProgress } from '@/features/gamification/core/levels';
import { ACHIEVEMENTS } from '@/features/gamification/core/achievements';
import {
  CHALLENGES,
  evaluateAllChallenges,
  formatWeekRangeLabel,
  getWeekBoundaries,
} from '@/features/gamification/core/challenges';
import { getEquippedTitleLabel } from '@/features/gamification/core/rewards';
import { persistEquippedRewardsToCloud } from '@/features/sync/core/cosmeticsSync';
import { calculateCollectorStats } from '@/features/gamification/core/stats';
import { notifyGamificationResult } from '@/features/gamification/core/notifications';
import { AchievementCard } from '@/features/gamification/components/AchievementCard';
import { ChallengeCard } from '@/features/gamification/components/ChallengeCard';
import { CollectorStatsPanel } from '@/features/gamification/components/CollectorStatsPanel';
import { XpHistoryFeed } from '@/features/gamification/components/XpHistoryFeed';
import { RewardsPanel } from '@/features/gamification/components/RewardsPanel';
import { XpClaimBurst } from '@/features/gamification/components/XpClaimBurst';
import { WrappedDialog } from '@/features/gamification/components/WrappedDialog';
import type {
  AchievementCategory,
  ChallengeProgress,
  UnlockedAchievement,
} from '@/interfaces/gamification.interface';
import { cn } from '@/lib/utils';

type ActiveTab =
  | 'achievements'
  | 'challenges'
  | 'rewards'
  | 'stats'
  | 'history';
type FilterCategory = 'all' | AchievementCategory;

interface CategoryFilterOption {
  key: FilterCategory;
  label: string;
  icon: typeof Trophy;
}

const CATEGORY_OPTIONS: CategoryFilterOption[] = [
  { key: 'all', label: 'Todos', icon: Trophy },
  { key: 'catalog', label: 'Catálogo', icon: Layers },
  { key: 'completion', label: 'Completados', icon: CheckCircle2 },
  { key: 'reviews', label: 'Reseñas', icon: MessageSquareText },
  { key: 'streaks', label: 'Rachas', icon: Flame },
  { key: 'special', label: 'Especiales', icon: Zap },
];

function useAnimatedCounter(target: number, durationMs = 450): number {
  const [displayed, setDisplayed] = useState(target);
  const previousRef = useRef(target);

  useEffect(() => {
    const startValue = previousRef.current;
    previousRef.current = target;

    if (target <= startValue || typeof requestAnimationFrame !== 'function') {
      setDisplayed(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - ratio, 3);
      setDisplayed(Math.round(startValue + (target - startValue) * eased));
      if (ratio < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return displayed;
}

export function AchievementsPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('achievements');
  const [selectedCategory, setSelectedCategory] =
    useState<FilterCategory>('all');
  const [isWrappedOpen, setIsWrappedOpen] = useState(false);
  const [xpBurst, setXpBurst] = useState<{ key: number; amount: number }>({
    key: 0,
    amount: 0,
  });

  // Stores
  const totalXp = useGamificationStore((state) => state.totalXp);
  const streak = useGamificationStore((state) => state.streak);
  const unlockedAchievements = useGamificationStore(
    (state) => state.unlockedAchievements
  );
  const xpHistory = useGamificationStore((state) => state.xpHistory);
  const claimedChallengeIds = useGamificationStore(
    (state) => state.claimedChallengeIds
  );
  const equippedFrameId = useGamificationStore(
    (state) => state.equippedFrameId
  );
  const equippedTitleId = useGamificationStore(
    (state) => state.equippedTitleId
  );
  const equippedPresetAvatarId = useGamificationStore(
    (state) => state.equippedPresetAvatarId
  );
  const claimChallengeReward = useGamificationStore(
    (state) => state.claimChallengeReward
  );
  const equipFrame = useGamificationStore((state) => state.equipFrame);
  const equipTitle = useGamificationStore((state) => state.equipTitle);
  const equipPresetAvatar = useGamificationStore(
    (state) => state.equipPresetAvatar
  );

  const profile = useProfileStore((state) => state.profile);
  const collections = useCollectionsStore((state) => state.collections);
  const items = useItemsStore((state) => state.items);

  // Fecha y límites de semana
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const boundaries = useMemo(() => getWeekBoundaries(today), [today]);
  const weekSummary = useMemo(
    () => formatWeekRangeLabel(today, boundaries),
    [today, boundaries]
  );

  // Nivel, título equipado y progreso suavizado
  const animatedXp = useAnimatedCounter(totalXp);
  const progress = calculateLevelProgress(totalXp);
  const displayTitle = getEquippedTitleLabel(equippedTitleId, totalXp);
  const unlockedCount = unlockedAchievements.length;
  const totalCount = ACHIEVEMENTS.length;
  const overallPercentage =
    totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  // Mapa de logros desbloqueados
  const unlockedMap = useMemo(() => {
    const map = new Map<string, UnlockedAchievement>();
    for (const item of unlockedAchievements) {
      map.set(item.achievementId, item);
    }
    return map;
  }, [unlockedAchievements]);

  // Contadores por categoría de logros
  const categoryCounts = useMemo(() => {
    const counts: Record<FilterCategory, { total: number; unlocked: number }> = {
      all: { total: totalCount, unlocked: unlockedCount },
      catalog: { total: 0, unlocked: 0 },
      completion: { total: 0, unlocked: 0 },
      reviews: { total: 0, unlocked: 0 },
      streaks: { total: 0, unlocked: 0 },
      special: { total: 0, unlocked: 0 },
    };

    for (const ach of ACHIEVEMENTS) {
      if (counts[ach.category]) {
        counts[ach.category].total += 1;
        if (unlockedMap.has(ach.id)) {
          counts[ach.category].unlocked += 1;
        }
      }
    }

    return counts;
  }, [totalCount, unlockedCount, unlockedMap]);

  // Lista filtrada de logros
  const filteredAchievements = useMemo(() => {
    if (selectedCategory === 'all') {
      return ACHIEVEMENTS;
    }
    return ACHIEVEMENTS.filter((ach) => ach.category === selectedCategory);
  }, [selectedCategory]);

  // Evaluación de retos
  const challengeProgresses = useMemo(() => {
    return evaluateAllChallenges(
      CHALLENGES,
      {
        collections,
        items,
        xpHistory,
        totalXp,
        streak,
        claimedChallengeIds,
      },
      today
    );
  }, [
    collections,
    items,
    xpHistory,
    totalXp,
    streak,
    claimedChallengeIds,
    today,
  ]);

  // Retos pendientes de reclamar (para badge)
  const unclaimedChallengesCount = useMemo(() => {
    return challengeProgresses.filter((cp) => cp.isCompleted && !cp.isClaimed)
      .length;
  }, [challengeProgresses]);

  // Estadísticas del coleccionista
  const collectorStats = useMemo(() => {
    return calculateCollectorStats(collections, items);
  }, [collections, items]);

  // Acción de reclamar recompensa
  const handleClaimChallenge = (challengeProg: ChallengeProgress) => {
    const now = new Date().toISOString();
    const result = claimChallengeReward({
      uniqueKey: challengeProg.uniqueKey,
      xpReward: challengeProg.xpReward,
      title: challengeProg.title,
      now,
      isCompleted: challengeProg.isCompleted,
    });

    if (result.totalXpGained > 0) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(30);
      }
      setXpBurst((prev) => ({
        key: prev.key + 1,
        amount: result.totalXpGained,
      }));
      toast.success(
        `¡Reto completado! ${challengeProg.title} (+${challengeProg.xpReward} XP)`,
        {
          description: `+${challengeProg.xpReward} XP conseguidos`,
          className:
            'border-amber-400/70 bg-amber-50/95 text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/90 dark:text-amber-100',
        }
      );
      if (result.leveledUp) {
        notifyGamificationResult(result);
      }
    }
  };

  // Configuración de pestañas
  const tabList: {
    key: ActiveTab;
    label: string;
    icon: ComponentType<LucideProps>;
    badge?: number;
  }[] = [
    { key: 'achievements', label: 'Logros', icon: Award },
    {
      key: 'challenges',
      label: 'Retos',
      icon: Target,
      badge: unclaimedChallengesCount,
    },
    { key: 'rewards', label: 'Recompensas', icon: Gift },
    { key: 'stats', label: 'Estadísticas', icon: BarChart3 },
    { key: 'history', label: 'Historial', icon: History },
  ];

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') {
      return;
    }
    e.preventDefault();
    const nextIndex =
      e.key === 'ArrowRight'
        ? (currentIndex + 1) % tabList.length
        : (currentIndex - 1 + tabList.length) % tabList.length;

    setActiveTab(tabList[nextIndex].key);
    const nextTabElement = document.getElementById(
      `tab-${tabList[nextIndex].key}`
    );
    nextTabElement?.focus();
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="container mx-auto max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        {/* Navegación de vuelta */}
        <div className="mb-6">
          <BackToCollectionsLink />
        </div>

        {/* Tarjeta de resumen de perfil del coleccionista */}
        <section
          aria-label="Resumen de nivel y experiencia"
          className="relative overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-border/70 bg-white dark:bg-gradient-to-br dark:from-card dark:to-card/60 p-6 sm:p-8 shadow-sm"
        >
          <XpClaimBurst xpAmount={xpBurst.amount} burstKey={xpBurst.key} />
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4 sm:gap-5">
              <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/30">
                <Sparkles className="h-8 w-8 sm:h-10 sm:w-10" aria-hidden="true" />
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                    Nivel {progress.level}
                  </span>
                  <span className="rounded-full bg-primary/10 px-3 py-0.5 text-xs font-semibold text-primary border border-primary/20">
                    {progress.title}
                  </span>
                  {displayTitle !== progress.title && (
                    <span className="rounded-full bg-amber-500/15 px-3 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      {displayTitle}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground">
                  {progress.currentLevelXp} / {progress.nextLevelXp} XP para el
                  siguiente nivel ({progress.progressPercentage}%)
                </p>
              </div>
            </div>

            {/* Métricas destacadas */}
            <div className="grid grid-cols-3 gap-3 sm:gap-6 border-t lg:border-t-0 lg:border-l border-border/60 pt-4 lg:pt-0 lg:pl-6 text-center sm:text-left">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  XP Total
                </p>
                <p className="mt-1 font-mono text-base sm:text-xl font-bold text-foreground tabular-nums">
                  {animatedXp}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Racha
                </p>
                <div className="mt-1 flex items-center justify-center sm:justify-start gap-1 font-mono text-base sm:text-xl font-bold text-amber-500">
                  <Flame className="h-4 w-4 fill-amber-500" aria-hidden="true" />
                  <span>{streak.currentStreak} d</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Récord: {streak.longestStreak} d
                </p>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Logros
                </p>
                <div className="mt-1 flex items-center justify-center sm:justify-start gap-1 font-mono text-base sm:text-xl font-bold text-foreground">
                  <Award className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>
                    {unlockedCount}
                    <span className="text-muted-foreground text-sm font-normal">
                      /{totalCount}
                    </span>
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {overallPercentage}% completado
                </p>
              </div>
            </div>
          </div>

          {/* Barra de progreso de XP detallada */}
          <div className="mt-6 pt-5 border-t border-border/50">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
              <span className="font-medium text-foreground">
                Progreso del Nivel {progress.level}
              </span>
              <span className="font-mono font-semibold">
                {progress.progressPercentage}%
              </span>
            </div>

            <div
              className="h-3 w-full overflow-hidden rounded-full bg-muted border border-border/40"
              role="progressbar"
              aria-valuenow={progress.progressPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progreso del Nivel ${progress.level}: ${progress.progressPercentage}%`}
            >
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-700 ease-out"
                style={{ width: `${progress.progressPercentage}%` }}
              />
            </div>
          </div>
        </section>

        {/* Pestañas de Navegación Accesibles */}
        <div className="mt-8 border-b border-border/70 pb-px">
          <div
            role="tablist"
            aria-label="Pestañas de gamificación y progreso"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1"
          >
            {tabList.map((tab, index) => {
              const isSelected = activeTab === tab.key;
              const IconComponent = tab.icon;

              return (
                <button
                  key={tab.key}
                  id={`tab-${tab.key}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls={`panel-${tab.key}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={cn(
                    'relative inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring shrink-0',
                    isSelected
                      ? 'bg-card text-foreground shadow-xs border border-border/80'
                      : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                  )}
                >
                  <IconComponent
                    className={cn(
                      'h-4 w-4',
                      isSelected ? 'text-primary' : 'text-muted-foreground'
                    )}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>

                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      aria-label={`${tab.badge} recompensas pendientes de reclamar`}
                      className="inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs animate-pulse"
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Panel 1: Logros e Insignias */}
        {activeTab === 'achievements' && (
          <section
            id="panel-achievements"
            role="tabpanel"
            aria-labelledby="tab-achievements"
            tabIndex={0}
            className="mt-6 focus-visible:outline-hidden"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2">
              <div>
                <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                  Catálogo de Insignias
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Desbloquea insignias honoríficas catalogando, completando ítems y compartiendo opiniones.
                </p>
              </div>

              <span className="text-xs text-muted-foreground self-start sm:self-auto font-mono">
                {unlockedCount} de {totalCount} conseguidos
              </span>
            </div>

            {/* Píldoras de filtro de categoría */}
            <div
              role="toolbar"
              aria-label="Filtrar logros por categoría"
              className="mt-4 flex flex-wrap items-center gap-2 pb-2"
            >
              {CATEGORY_OPTIONS.map((opt) => {
                const counts = categoryCounts[opt.key];
                const isSelected = selectedCategory === opt.key;
                const IconComp = opt.icon;

                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSelectedCategory(opt.key)}
                    aria-pressed={isSelected}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'border border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <IconComp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{opt.label}</span>
                    <span
                      className={cn(
                        'ml-1 font-mono text-[10px] rounded-full px-1.5 py-0.2',
                        isSelected
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {counts.unlocked}/{counts.total}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Cuadrícula responsiva de logros */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAchievements.map((achievement) => (
                <AchievementCard
                  key={achievement.id}
                  achievement={achievement}
                  unlockedInfo={unlockedMap.get(achievement.id)}
                />
              ))}
            </div>
          </section>
        )}

        {/* Panel 2: Retos y Desafíos */}
        {activeTab === 'challenges' && (
          <section
            id="panel-challenges"
            role="tabpanel"
            aria-labelledby="tab-challenges"
            tabIndex={0}
            className="mt-6 focus-visible:outline-hidden"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border/60">
              <div>
                <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                  Retos y Desafíos
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Completa objetivos semanales o hitos de tu catálogo para sumar experiencia y subir de nivel.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-card border border-zinc-200 dark:border-border/70 px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{weekSummary.rangeLabel}</span>
                </div>
                <span className="inline-flex items-center rounded-xl bg-amber-500/12 border border-amber-500/25 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {weekSummary.remainingLabel}
                </span>
              </div>
            </div>

            {/* Cuadrícula responsiva de tarjetas de reto */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {challengeProgresses.map((prog) => (
                <ChallengeCard
                  key={prog.uniqueKey}
                  progress={prog}
                  onClaim={handleClaimChallenge}
                />
              ))}
            </div>
          </section>
        )}

        {/* Panel 3: Recompensas desbloqueables por nivel */}
        {activeTab === 'rewards' && (
          <section
            id="panel-rewards"
            role="tabpanel"
            aria-labelledby="tab-rewards"
            tabIndex={0}
            className="mt-6 focus-visible:outline-hidden"
          >
            <RewardsPanel
              totalXp={totalXp}
              equippedFrameId={equippedFrameId}
              equippedTitleId={equippedTitleId}
              equippedPresetAvatarId={equippedPresetAvatarId}
              displayName={profile?.displayName || 'Coleccionista'}
              avatarUrl={profile?.avatarUrl}
              onEquipFrame={(frameId) => {
                if (equipFrame(frameId)) {
                  const latest = useGamificationStore.getState();
                  void persistEquippedRewardsToCloud({
                    equippedFrameId: latest.equippedFrameId,
                    equippedTitleId: latest.equippedTitleId,
                    equippedPresetAvatarId: latest.equippedPresetAvatarId,
                  });
                  toast.success('Marco de avatar equipado');
                }
              }}
              onEquipTitle={(titleId) => {
                if (equipTitle(titleId)) {
                  const latest = useGamificationStore.getState();
                  void persistEquippedRewardsToCloud({
                    equippedFrameId: latest.equippedFrameId,
                    equippedTitleId: latest.equippedTitleId,
                    equippedPresetAvatarId: latest.equippedPresetAvatarId,
                  });
                  toast.success('Título de perfil equipado');
                }
              }}
              onEquipPresetAvatar={(avatarId) => {
                if (equipPresetAvatar(avatarId)) {
                  const latest = useGamificationStore.getState();
                  void persistEquippedRewardsToCloud({
                    equippedFrameId: latest.equippedFrameId,
                    equippedTitleId: latest.equippedTitleId,
                    equippedPresetAvatarId: latest.equippedPresetAvatarId,
                  });
                  toast.success(
                    avatarId
                      ? 'Avatar ilustrado equipado'
                      : 'Avatar personalizado restaurado'
                  );
                }
              }}
            />
          </section>
        )}

        {/* Panel 3: Estadísticas del Coleccionista */}
        {activeTab === 'stats' && (
          <section
            id="panel-stats"
            role="tabpanel"
            aria-labelledby="tab-stats"
            tabIndex={0}
            className="mt-6 focus-visible:outline-hidden"
          >
            <div className="pb-4 mb-6 border-b border-border/60">
              <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                Analíticas del Coleccionista
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Métricas cuantitativas del estado de tus colecciones, valoraciones y reflexiones.
              </p>
            </div>

            {/* Banner destacado Hoardex Wrapped */}
            <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-linear-to-r from-indigo-500/10 via-purple-500/10 to-transparent border border-indigo-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-linear-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-xs shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Hoardex Wrapped
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Revive tu año en diapositivas interactivas con tus aficiones, títulos top y estadísticas.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button
                  onClick={() => setIsWrappedOpen(true)}
                  size="sm"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex-1 sm:flex-none gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  Ver mi Wrapped
                </Button>
              </div>
            </div>

            <CollectorStatsPanel stats={collectorStats} />
          </section>
        )}

        {/* Panel 4: Historial de Experiencia */}
        {activeTab === 'history' && (
          <section
            id="panel-history"
            role="tabpanel"
            aria-labelledby="tab-history"
            tabIndex={0}
            className="mt-6 focus-visible:outline-hidden"
          >
            <div className="pb-4 mb-6 border-b border-border/60">
              <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                Historial de Experiencia
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Registro cronológico de tus actividades recientes y puntos de XP acumulados.
              </p>
            </div>

            <XpHistoryFeed events={xpHistory} />
          </section>
        )}
      </main>

      {/* Modal de Hoardex Wrapped */}
      <WrappedDialog
        open={isWrappedOpen}
        onOpenChange={setIsWrappedOpen}
      />
    </div>
  );
}
