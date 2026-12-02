import type {
  EquippedRewards,
  GamificationReward,
  RewardCategory,
  RewardUnlockStatus,
} from '@/interfaces/gamification.interface';
import { calculateLevelProgress } from './levels';

export type PresetAvatarId =
  | 'avatar_retro_pad'
  | 'avatar_arcane_tome'
  | 'avatar_golden_vinyl'
  | 'avatar_critical_dice'
  | 'avatar_vip_clapper';

export const PRESET_AVATAR_IDS: ReadonlySet<string> = new Set<PresetAvatarId>([
  'avatar_retro_pad',
  'avatar_arcane_tome',
  'avatar_golden_vinyl',
  'avatar_critical_dice',
  'avatar_vip_clapper',
]);

export function isPresetAvatarId(
  id: string | null | undefined
): id is PresetAvatarId {
  return Boolean(id && PRESET_AVATAR_IDS.has(id));
}

export const DEFAULT_EQUIPPED_REWARDS: EquippedRewards = {
  frameId: 'frame_classic',
  titleId: 'title_initiated',
  presetAvatarId: null,
};

export const GAMIFICATION_REWARDS: GamificationReward[] = [
  // --- Marcos de Avatar ---
  {
    id: 'frame_classic',
    category: 'frame',
    name: 'Clásico',
    description: 'Marco limpio estándar para tu avatar de coleccionista.',
    requiredLevel: 1,
    requiredXp: 0,
    visualKey: 'classic',
  },
  {
    id: 'frame_amber',
    category: 'frame',
    name: 'Ámbar Coleccionista',
    description: 'Anillo degradado dorado con un brillo cálido sutil.',
    requiredLevel: 2,
    requiredXp: 150,
    visualKey: 'amber',
  },
  {
    id: 'frame_cyber',
    category: 'frame',
    name: 'Neón Cyber',
    description: 'Borde luminoso cian y violeta de estética futurista.',
    requiredLevel: 3,
    requiredXp: 300,
    visualKey: 'cyber',
  },
  {
    id: 'frame_emerald',
    category: 'frame',
    name: 'Esmeralda Élite',
    description: 'Anillo esmeralda brillante para curadores dedicados.',
    requiredLevel: 4,
    requiredXp: 500,
    visualKey: 'emerald',
  },
  {
    id: 'frame_royal',
    category: 'frame',
    name: 'Corona Real',
    description: 'Marco real dorado y púrpura reservado a los veteranos.',
    requiredLevel: 5,
    requiredXp: 800,
    visualKey: 'royal',
  },

  // --- Avatares Ilustrados Exclusivos ---
  {
    id: 'avatar_retro_pad',
    category: 'avatar',
    name: 'Mando Retro',
    description: 'Ilustración pixel-friendly para amantes del videojuego clásico.',
    requiredLevel: 1,
    requiredXp: 0,
    visualKey: 'retro_pad',
  },
  {
    id: 'avatar_arcane_tome',
    category: 'avatar',
    name: 'Tomo Arcano',
    description: 'Grimorio dorado para devoradores de sagas y literatura.',
    requiredLevel: 2,
    requiredXp: 150,
    visualKey: 'arcane_tome',
  },
  {
    id: 'avatar_golden_vinyl',
    category: 'avatar',
    name: 'Vinilo Dorado',
    description: 'Disco edición coleccionista con destello metálico.',
    requiredLevel: 3,
    requiredXp: 300,
    visualKey: 'golden_vinyl',
  },
  {
    id: 'avatar_critical_dice',
    category: 'avatar',
    name: 'Dado Crítico',
    description: 'Poliedro de 20 caras listo para tu próxima partida.',
    requiredLevel: 4,
    requiredXp: 500,
    visualKey: 'critical_dice',
  },
  {
    id: 'avatar_vip_clapper',
    category: 'avatar',
    name: 'Claqueta VIP',
    description: 'Emblema cinematográfico para cinéfilos y seriéfilos.',
    requiredLevel: 5,
    requiredXp: 800,
    visualKey: 'vip_clapper',
  },

  // --- Títulos de Perfil Equipables ---
  {
    id: 'title_initiated',
    category: 'title',
    name: 'Iniciado',
    description: 'Tu primer título al comenzar tu archivo en Hoardex.',
    requiredLevel: 1,
    requiredXp: 0,
    visualKey: 'initiated',
  },
  {
    id: 'title_apprentice',
    category: 'title',
    name: 'Aprendiz de Coleccionista',
    description: 'Primeros pasos firmes organizando tus estanterías.',
    requiredLevel: 2,
    requiredXp: 150,
    visualKey: 'apprentice',
  },
  {
    id: 'title_relic_hunter',
    category: 'title',
    name: 'Cazador de Reliquias',
    description: 'Siempre tras la pista de joyas raras y clásicos olvidados.',
    requiredLevel: 3,
    requiredXp: 300,
    visualKey: 'relic_hunter',
  },
  {
    id: 'title_expert_curator',
    category: 'title',
    name: 'Curador Experto',
    description: 'Criterio afinado y catálogo en constante crecimiento.',
    requiredLevel: 4,
    requiredXp: 500,
    visualKey: 'expert_curator',
  },
  {
    id: 'title_hoardex_legend',
    category: 'title',
    name: 'Leyenda Hoardex',
    description: 'Distinción suprema para las grandes colecciones completadas.',
    requiredLevel: 5,
    requiredXp: 800,
    visualKey: 'hoardex_legend',
  },
];

/**
 * Determina de forma pura si una recompensa está desbloqueada dada la XP total.
 */
export function isRewardUnlocked(
  reward: GamificationReward,
  totalXp: number
): boolean {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const { level } = calculateLevelProgress(safeXp);
  return level >= reward.requiredLevel && safeXp >= reward.requiredXp;
}

/**
 * Busca una recompensa por su identificador único.
 */
export function getRewardById(
  rewardId: string | null | undefined
): GamificationReward | undefined {
  if (!rewardId) return undefined;
  return GAMIFICATION_REWARDS.find((reward) => reward.id === rewardId);
}

/**
 * Devuelve las recompensas de una categoría específica.
 */
export function getRewardsByCategory(
  category: RewardCategory
): GamificationReward[] {
  return GAMIFICATION_REWARDS.filter((reward) => reward.category === category);
}

/**
 * Resuelve de manera segura las recompensas equipadas validando que existan
 * y sigan desbloqueadas para la XP actual.
 */
export function resolveEquippedRewards(
  totalXp: number,
  equipped: Partial<EquippedRewards>
): EquippedRewards {
  const frameReward = getRewardById(equipped.frameId);
  const frameId =
    frameReward &&
    frameReward.category === 'frame' &&
    isRewardUnlocked(frameReward, totalXp)
      ? frameReward.id
      : DEFAULT_EQUIPPED_REWARDS.frameId;

  const titleReward = getRewardById(equipped.titleId);
  const titleId =
    titleReward &&
    titleReward.category === 'title' &&
    isRewardUnlocked(titleReward, totalXp)
      ? titleReward.id
      : DEFAULT_EQUIPPED_REWARDS.titleId;

  const avatarReward = getRewardById(equipped.presetAvatarId);
  const presetAvatarId =
    avatarReward &&
    avatarReward.category === 'avatar' &&
    isRewardUnlocked(avatarReward, totalXp)
      ? avatarReward.id
      : null;

  return { frameId, titleId, presetAvatarId };
}

/**
 * Evalúa todo el catálogo indicando estado de desbloqueo y equipamiento.
 */
export function getRewardsWithStatus(
  totalXp: number,
  equipped: EquippedRewards
): RewardUnlockStatus[] {
  const resolved = resolveEquippedRewards(totalXp, equipped);

  return GAMIFICATION_REWARDS.map((reward) => {
    const isUnlocked = isRewardUnlocked(reward, totalXp);
    let isEquipped = false;
    if (reward.category === 'frame') {
      isEquipped = resolved.frameId === reward.id;
    } else if (reward.category === 'title') {
      isEquipped = resolved.titleId === reward.id;
    } else if (reward.category === 'avatar') {
      isEquipped = resolved.presetAvatarId === reward.id;
    }

    return { reward, isUnlocked, isEquipped };
  });
}

/**
 * Obtiene el texto visible del título equipado (o título base del nivel si no aplica).
 */
export function getEquippedTitleLabel(
  titleId: string | null | undefined,
  totalXp: number
): string {
  const reward = getRewardById(titleId);
  if (reward && reward.category === 'title' && isRewardUnlocked(reward, totalXp)) {
    return reward.name;
  }
  return calculateLevelProgress(totalXp).title;
}
