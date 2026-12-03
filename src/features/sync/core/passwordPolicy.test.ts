import { describe, expect, it } from 'vitest';
import {
  MIN_STRONG_PASSWORD_LENGTH,
  validateStrongPassword,
} from './passwordPolicy';

describe('validateStrongPassword', () => {
  it('accepts a strong password meeting all 5 security criteria', () => {
    const result = validateStrongPassword('Hoardex#2026');

    expect(result.isValid).toBe(true);
    expect(result.error).toBeNull();
    expect(result.rules).toHaveLength(5);
    expect(result.rules.every((r) => r.met)).toBe(true);
  });

  it('rejects passwords shorter than 10 characters', () => {
    const result = validateStrongPassword('Aa1!short');

    expect(MIN_STRONG_PASSWORD_LENGTH).toBe(10);
    expect(result.isValid).toBe(false);
    expect(result.rules.find((r) => r.id === 'minLength')?.met).toBe(false);
    expect(result.error).toContain('mínimo 10 caracteres');
  });

  it('rejects missing uppercase letters', () => {
    const result = validateStrongPassword('hoardex#2026');

    expect(result.isValid).toBe(false);
    expect(result.rules.find((r) => r.id === 'uppercase')?.met).toBe(false);
    expect(result.error).toContain('mayúscula');
  });

  it('rejects missing lowercase letters', () => {
    const result = validateStrongPassword('HOARDEX#2026');

    expect(result.isValid).toBe(false);
    expect(result.rules.find((r) => r.id === 'lowercase')?.met).toBe(false);
    expect(result.error).toContain('minúscula');
  });

  it('rejects missing digits', () => {
    const result = validateStrongPassword('Hoardex#Secure');

    expect(result.isValid).toBe(false);
    expect(result.rules.find((r) => r.id === 'digit')?.met).toBe(false);
    expect(result.error).toContain('número');
  });

  it('rejects missing special characters', () => {
    const result = validateStrongPassword('Hoardex2026Ok');

    expect(result.isValid).toBe(false);
    expect(result.rules.find((r) => r.id === 'special')?.met).toBe(false);
    expect(result.error).toContain('carácter especial');
  });
});
