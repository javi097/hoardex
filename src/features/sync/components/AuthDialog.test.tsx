import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { AuthDialog } from './AuthDialog';
import { useSyncStore } from '@/features/sync/store/sync.store';

const mockSignIn = vi.fn();
const mockSignUp = vi.fn();
const mockSignInWithOAuth = vi.fn();
let mockIsConfigured = true;

vi.mock('@/features/sync/hooks/useAuth', () => ({
  useAuth: () => ({
    signIn: mockSignIn,
    signUp: mockSignUp,
    signInWithOAuth: mockSignInWithOAuth,
    signOut: vi.fn(),
    user: null,
    isSupabaseConfigured: mockIsConfigured,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('AuthDialog', () => {
  const onOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useSyncStore.getState().resetSyncState();
    mockIsConfigured = true;
    mockSignInWithOAuth.mockResolvedValue({ success: true });
  });

  it('renders modal dialog when open is true', () => {
    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    expect(screen.getByRole('dialog')).toBeDefined();
    expect(screen.getByRole('heading', { name: /Iniciar sesión/i })).toBeDefined();
    expect(screen.getByLabelText(/Correo electrónico/i)).toBeDefined();
    expect(screen.getByLabelText(/Contraseña/i)).toBeDefined();
  });

  it('switches between Iniciar sesión and Crear cuenta modes', async () => {
    const user = userEvent.setup();
    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    const signUpTab = screen.getByRole('tab', { name: /Crear cuenta/i });
    await user.click(signUpTab);

    expect(screen.getByRole('heading', { name: /Crear cuenta/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Registrarme/i })).toBeDefined();

    const signInTab = screen.getByRole('tab', { name: /Iniciar sesión/i });
    await user.click(signInTab);

    expect(screen.getByRole('heading', { name: /Iniciar sesión/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Entrar/i })).toBeDefined();
  });

  it('validates password length on client before submission', async () => {
    const user = userEvent.setup();
    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'test@hoardex.app');
    await user.type(screen.getByLabelText(/Contraseña/i), '123'); // < 6 caracteres
    await user.click(screen.getByRole('button', { name: /Entrar/i }));

    expect(mockSignIn).not.toHaveBeenCalled();
    expect(
      screen.getByText(/La contraseña debe tener al menos 6 caracteres/i)
    ).toBeDefined();
  });

  it('submits signIn and closes dialog on success', async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({ success: true });

    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'user@hoardex.app');
    await user.type(screen.getByLabelText(/Contraseña/i), 'secret123');
    await user.click(screen.getByRole('button', { name: /Entrar/i }));

    expect(mockSignIn).toHaveBeenCalledWith('user@hoardex.app', 'secret123');
    expect(toast.success).toHaveBeenCalledWith('¡Bienvenido de nuevo a Hoardex!');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('displays error message when signIn fails', async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({
      success: false,
      error: 'Credenciales inválidas',
    });

    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'user@hoardex.app');
    await user.type(screen.getByLabelText(/Contraseña/i), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /Entrar/i }));

    expect(mockSignIn).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.getByText('Credenciales inválidas')).toBeDefined();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('submits signUp and sets pendingVerificationEmail when email confirmation is required', async () => {
    const user = userEvent.setup();
    mockSignUp.mockResolvedValue({
      success: true,
      requiresEmailConfirmation: true,
    });

    render(
      <AuthDialog
        open={true}
        onOpenChange={onOpenChange}
        initialMode="signUp"
      />
    );

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'new@hoardex.app');
    await user.type(screen.getByLabelText(/^Contraseña$/i), 'StrongPass123!');
    await user.type(
      screen.getByLabelText(/^Confirmar contraseña$/i),
      'StrongPass123!'
    );

    const submitBtn = screen.getByRole('button', { name: /Registrarme/i });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);
    await user.click(submitBtn);

    expect(mockSignUp).toHaveBeenCalledWith('new@hoardex.app', 'StrongPass123!');
    expect(useSyncStore.getState().pendingVerificationEmail).toBe(
      'new@hoardex.app'
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows immediate session toast when signUp returns requiresEmailConfirmation: false', async () => {
    const user = userEvent.setup();
    mockSignUp.mockResolvedValue({
      success: true,
      requiresEmailConfirmation: false,
    });

    render(
      <AuthDialog
        open={true}
        onOpenChange={onOpenChange}
        initialMode="signUp"
      />
    );

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'auto@hoardex.app');
    await user.type(screen.getByLabelText(/^Contraseña$/i), 'StrongPass123!');
    await user.type(
      screen.getByLabelText(/^Confirmar contraseña$/i),
      'StrongPass123!'
    );

    await user.click(screen.getByRole('button', { name: /Registrarme/i }));

    expect(toast.success).toHaveBeenCalledWith(
      'Cuenta creada con éxito. ¡Sesión iniciada!'
    );
    expect(useSyncStore.getState().pendingVerificationEmail).toBeNull();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('enforces strong password checklist, password confirmation and visibility toggles in signUp mode only', async () => {
    const user = userEvent.setup();
    render(
      <AuthDialog
        open={true}
        onOpenChange={onOpenChange}
        initialMode="signUp"
      />
    );

    const checklist = screen.getByTestId('password-checklist');
    expect(checklist).toBeDefined();

    const passwordInput = screen.getByLabelText(/^Contraseña$/i) as HTMLInputElement;
    const confirmInput = screen.getByLabelText(
      /^Confirmar contraseña$/i
    ) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', {
      name: /Registrarme/i,
    }) as HTMLButtonElement;

    expect(submitBtn.disabled).toBe(true);
    expect(passwordInput.type).toBe('password');
    expect(confirmInput.type).toBe('password');

    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(passwordInput.type).toBe('text');

    await user.click(
      screen.getByRole('button', { name: 'Mostrar confirmación de contraseña' })
    );
    expect(confirmInput.type).toBe('text');

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'new@hoardex.app');
    await user.type(passwordInput, 'weakpass');
    expect(submitBtn.disabled).toBe(true);

    await user.clear(passwordInput);
    await user.type(passwordInput, 'StrongPass123!');
    await user.type(confirmInput, 'DifferentPass123!');

    expect(screen.getByText('Las contraseñas no coinciden.')).toBeDefined();
    expect(submitBtn.disabled).toBe(true);
    expect(mockSignUp).not.toHaveBeenCalled();

    // Cambiar a Iniciar sesión oculta checklist y confirmación y mantiene login intacto
    await user.click(screen.getByRole('tab', { name: /Iniciar sesión/i }));
    expect(screen.queryByTestId('password-checklist')).toBeNull();
    expect(screen.queryByLabelText(/^Confirmar contraseña$/i)).toBeNull();
  });

  it('renders OAuth buttons for Google and GitHub when isSupabaseConfigured is true', () => {
    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    expect(screen.getByRole('button', { name: /Continuar con Google/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Continuar con GitHub/i })).toBeDefined();
    expect(screen.queryByRole('button', { name: /Continuar con Apple/i })).toBeNull();
  });

  it('calls signInWithOAuth with correct provider when clicked and shows loading label', async () => {
    const oauthDeferred: { resolve?: (val: { success: boolean }) => void } = {};
    mockSignInWithOAuth.mockImplementationOnce(
      () =>
        new Promise<{ success: boolean }>((resolve) => {
          oauthDeferred.resolve = resolve;
        })
    );

    const user = userEvent.setup();
    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    const googleBtn = screen.getByRole('button', {
      name: /Continuar con Google/i,
    });
    expect(googleBtn.getAttribute('type')).toBe('button');

    await user.click(googleBtn);
    expect(mockSignInWithOAuth).toHaveBeenCalledWith('google');
    expect(screen.getByText('Redirigiendo a Google...')).toBeDefined();

    oauthDeferred.resolve?.({ success: true });
    await waitFor(() => {
      expect(screen.getByText('Continuar con Google')).toBeDefined();
    });

    await user.click(screen.getByRole('button', { name: /Continuar con GitHub/i }));
    expect(mockSignInWithOAuth).toHaveBeenCalledWith('github');
  });

  it('displays error and toast when OAuth login fails', async () => {
    const user = userEvent.setup();
    mockSignInWithOAuth.mockResolvedValue({
      success: false,
      error: 'Error al autorizar con Google.',
    });

    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole('button', { name: /Continuar con Google/i }));

    expect(toast.error).toHaveBeenCalledWith('Error al autorizar con Google.');
    expect(screen.getByText('Error al autorizar con Google.')).toBeDefined();
  });

  it('does not render OAuth buttons when isSupabaseConfigured is false', () => {
    mockIsConfigured = false;
    render(<AuthDialog open={true} onOpenChange={onOpenChange} />);

    expect(screen.queryByRole('button', { name: /Continuar con Google/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Continuar con Apple/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Continuar con GitHub/i })).toBeNull();
  });
});
