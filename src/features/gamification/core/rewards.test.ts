import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EQUIPPED_REWARDS,
  GAMIFICATION_REWARDS,
  getEquippedTitleLabel,
  getRewardById,
  getRewardsByCategory,
  getRewardsWithStatus,
  isRewardUnlocked,
  resolveEquippedRewards,
} from './rewards';

describe('rewards core', () => {
  it('contains all 5 frames, 5 preset avatars, and 5 titles', () => {
    expect(getRewardsByCategory('frame')).toHaveLength(5);
    expect(getRewardsByCategory('avatar')).toHaveLength(5);
    expect(getRewardsByCategory('title')).toHaveLength(5);
    expect(GAMIFICATION_REWARDS).toHaveLength(15);
  });

  it('unlocks level 1 rewards at 0 XP and locks higher tier rewards', () => {
    const classic = getRewardById('frame_classic')!;
    const amber = getRewardById('frame_amber')!;
    const cyber = getRewardById('frame_cyber')!;
    const emerald = getRewardById('frame_emerald')!;
    const royal = getRewardById('frame_royal')!;

    expect(isRewardUnlocked(classic, 0)).toBe(true);
    expect(isRewardUnlocked(amber, 0)).toBe(false);
    expect(isRewardUnlocked(amber, 149)).toBe(false);
    expect(isRewardUnlocked(amber, 150)).toBe(true);

    expect(isRewardUnlocked(cyber, 299)).toBe(false);
    expect(isRewardUnlocked(cyber, 300)).toBe(true);

    expect(isRewardUnlocked(emerald, 499)).toBe(false);
    expect(isRewardUnlocked(emerald, 500)).toBe(true);

    expect(isRewardUnlocked(royal, 799)).toBe(false);
    expect(isRewardUnlocked(royal, 800)).toBe(true);
  });

  it('resolves equipped rewards safely when XP drops or IDs are invalid', () => {
    const resolvedLocked = resolveEquippedRewards(100, {
      frameId: 'frame_royal',
      titleId: 'title_hoardex_legend',
      presetAvatarId: 'avatar_vip_clapper',
    });

    expect(resolvedLocked).toEqual(DEFAULT_EQUIPPED_REWARDS);

    const resolvedUnlocked = resolveEquippedRewards(850, {
      frameId: 'frame_royal',
      titleId: 'title_hoardex_legend',
      presetAvatarId: 'avatar_vip_clapper',
    });

    expect(resolvedUnlocked).toEqual({
      frameId: 'frame_royal',
      titleId: 'title_hoardex_legend',
      presetAvatarId: 'avatar_vip_clapper',
    });
  });

  it('computes status list with unlock and equipped flags', () => {
    const list = getRewardsWithStatus(320, {
      frameId: 'frame_cyber',
      titleId: 'title_relic_hunter',
      presetAvatarId: 'avatar_retro_pad',
    });

    const cyber = list.find((item) => item.reward.id === 'frame_cyber')!;
    const emerald = list.find((item) => item.reward.id === 'frame_emerald')!;
    const pad = list.find((item) => item.reward.id === 'avatar_retro_pad')!;

    expect(cyber.isUnlocked).toBe(true);
    expect(cyber.isEquipped).toBe(true);
    expect(emerald.isUnlocked).toBe(false);
    expect(emerald.isEquipped).toBe(false);
    expect(pad.isUnlocked).toBe(true);
    expect(pad.isEquipped).toBe(true);
  });

  it('returns equipped title label when unlocked or falls back to level title', () => {
    expect(getEquippedTitleLabel('title_relic_hunter', 300)).toBe(
      'Cazador de Reliquias'
    );
    expect(getEquippedTitleLabel('title_relic_hunter', 100)).toBe(
      'Aprendiz de Coleccionista'
    );
    expect(getEquippedTitleLabel(null, 0)).toBe('Iniciado');
  });
});
