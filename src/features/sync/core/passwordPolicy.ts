export type PasswordRuleId =
  | 'minLength'
  | 'uppercase'
  | 'lowercase'
  | 'digit'
  | 'special';

export interface PasswordRuleResult {
  id: PasswordRuleId;
  label: string;
  met: boolean;
}

export interface PasswordValidationResult {
  isValid: boolean;
  rules: PasswordRuleResult[];
  error: string | null;
}

export const MIN_STRONG_PASSWORD_LENGTH = 10;

const SPECIAL_CHAR_REGEX = /[!@#$%^&*()_+\-=[\]{};':"|,.<>/?]/;

/**
 * Evalúa una contraseña para el registro manual exigiendo longitud mínima y
 * diversidad de caracteres (mayúscula, minúscula, número y símbolo especial).
 */
export function validateStrongPassword(password: string): PasswordValidationResult {
  const rules: PasswordRuleResult[] = [
    {
      id: 'minLength',
      label: `Mínimo ${MIN_STRONG_PASSWORD_LENGTH} caracteres`,
      met: password.length >= MIN_STRONG_PASSWORD_LENGTH,
    },
    {
      id: 'uppercase',
      label: 'Al menos 1 mayúscula (A-Z)',
      met: /[A-Z]/.test(password),
    },
    {
      id: 'lowercase',
      label: 'Al menos 1 minúscula (a-z)',
      met: /[a-z]/.test(password),
    },
    {
      id: 'digit',
      label: 'Al menos 1 número (0-9)',
      met: /[0-9]/.test(password),
    },
    {
      id: 'special',
      label: 'Al menos 1 carácter especial (!@#$%^&*...)',
      met: SPECIAL_CHAR_REGEX.test(password),
    },
  ];

  const unmet = rules.filter((rule) => !rule.met);
  if (unmet.length === 0) {
    return {
      isValid: true,
      rules,
      error: null,
    };
  }

  return {
    isValid: false,
    rules,
    error: `La contraseña debe cumplir todos los requisitos: ${unmet
      .map((rule) => rule.label.toLowerCase())
      .join(', ')}.`,
  };
}
