import { describe, expect, it } from 'vitest';
import {
  APP_STAGE,
  APP_VERSION,
  APP_VERSION_BADGE_LABEL,
} from './version';

describe('version config', () => {
  it('exports centralized BETA v0.9.1.0 metadata', () => {
    expect(APP_STAGE).toBe('BETA');
    expect(APP_VERSION).toBe('0.9.1.0');
    expect(APP_VERSION_BADGE_LABEL).toBe('BETA · v0.9.1.0');
  });
});
