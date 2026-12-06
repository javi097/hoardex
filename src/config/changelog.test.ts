import { describe, expect, it } from 'vitest';
import {
  APP_CHANGELOG,
  CHANGELOG_MIN_VERSION,
  compareAppVersions,
  getUnseenChangelogEntries,
  type ChangelogEntry,
} from './changelog';

describe('changelog config & version comparison', () => {
  it('starts APP_CHANGELOG exclusively at 0.9.2.2 with latest 0.9.2.5 entry at top', () => {
    expect(CHANGELOG_MIN_VERSION).toBe('0.9.2.2');
    expect(APP_CHANGELOG.length).toBeGreaterThanOrEqual(4);
    expect(APP_CHANGELOG[0].version).toBe('0.9.2.5');
    expect(APP_CHANGELOG[1].version).toBe('0.9.2.4');
    expect(APP_CHANGELOG[2].version).toBe('0.9.2.3');
    expect(APP_CHANGELOG[APP_CHANGELOG.length - 1].version).toBe('0.9.2.2');
    expect(
      APP_CHANGELOG.every(
        (entry) => compareAppVersions(entry.version, '0.9.2.2') >= 0
      )
    ).toBe(true);
  });

  it('compares 4-segment versions numerically', () => {
    expect(compareAppVersions('0.9.2.2', '0.9.2.2')).toBe(0);
    expect(compareAppVersions('0.9.2.10', '0.9.2.2')).toBe(1);
    expect(compareAppVersions('0.9.2.2', '0.9.3.0')).toBe(-1);
    expect(compareAppVersions('1.0.0.0', '0.9.9.9')).toBe(1);
  });

  it('returns unseen entries from 0.9.2.2 on first visit and only 0.9.2.5 after seeing 0.9.2.4', () => {
    const firstVisit = getUnseenChangelogEntries(null, '0.9.2.5');
    expect(firstVisit.map((e) => e.version)).toEqual([
      '0.9.2.5',
      '0.9.2.4',
      '0.9.2.3',
      '0.9.2.2',
    ]);

    const upgradeVisit = getUnseenChangelogEntries('0.9.2.4', '0.9.2.5');
    expect(upgradeVisit.map((e) => e.version)).toEqual(['0.9.2.5']);
  });

  it('accumulates all unseen versions in descending order when user skips multiple updates', () => {
    const sampleCatalog: ChangelogEntry[] = [
      {
        version: '0.9.2.2',
        title: 'Base',
        date: '4 dic 2026',
        highlights: [{ emoji: '✨', title: 'Base', description: 'Inicial' }],
      },
      {
        version: '0.9.3.0',
        title: 'Nueva función',
        date: '10 dic 2026',
        highlights: [{ emoji: '🚀', title: 'Extra', description: 'Mejora 1' }],
      },
      {
        version: '0.9.3.5',
        title: 'Ajustes',
        date: '15 dic 2026',
        highlights: [{ emoji: '🎯', title: 'Ajuste', description: 'Mejora 2' }],
      },
    ];

    const unseen = getUnseenChangelogEntries('0.9.2.2', '0.9.3.5', sampleCatalog);
    expect(unseen.map((e) => e.version)).toEqual(['0.9.3.5', '0.9.3.0']);
  });

  it('returns empty array when lastSeenVersion is already up to date or newer', () => {
    expect(getUnseenChangelogEntries('0.9.2.2', '0.9.2.2')).toEqual([]);
    expect(getUnseenChangelogEntries('0.9.3.0', '0.9.2.2')).toEqual([]);
  });
});
