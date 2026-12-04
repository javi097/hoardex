import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { ProfileSettingsDialog } from './ProfileSettingsDialog';
import { MAX_AVATAR_FILE_SIZE_BYTES } from '../core/avatarUpload';
import type { Profile } from '@/interfaces/user.interface';

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockSaveProfile = vi.fn();
const mockUploadUserAvatar = vi.fn();
let mockProfile: Profile | null = null;

vi.mock('../hooks/useProfile', () => ({
  useProfile: () => ({
    profile: mockProfile,
    isLoading: false,
    saveProfile: mockSaveProfile,
    refreshProfile: vi.fn(),
  }),
}));

vi.mock('../core/avatarUpload', async () => {
  const actual = await vi.importActual<typeof import('../core/avatarUpload')>(
    '../core/avatarUpload'
  );
  return {
    ...actual,
    uploadUserAvatar: (...args: unknown[]) => mockUploadUserAvatar(...args),
  };
});

describe('ProfileSettingsDialog component', () => {
  const initialProfile: Profile = {
    id: 'user-123',
    username: 'alex_gamer',
    displayName: 'Alex Gamer',
    avatarUrl: 'https://example.com/alex.jpg',
    bio: 'Coleccionista retro y de PC.',
    isPublic: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockProfile = { ...initialProfile };
    mockSaveProfile.mockResolvedValue({ success: true });
    mockUploadUserAvatar.mockResolvedValue(
      'https://proj.supabase.co/storage/v1/object/public/avatars/user-123/avatar.webp?v=999'
    );
  });

  it('does not render dialog content when open is false', () => {
    render(<ProfileSettingsDialog open={false} onOpenChange={vi.fn()} />);
    expect(screen.queryByRole('heading', { name: /editar perfil/i })).toBeNull();
  });

  it('renders prefilled fields without manual avatar URL input', () => {
    render(<ProfileSettingsDialog open={true} onOpenChange={vi.fn()} />);

    expect(screen.getByRole('heading', { name: /editar perfil/i })).toBeDefined();
    expect(screen.getByDisplayValue('Alex Gamer')).toBeDefined();
    expect(screen.getByDisplayValue('alex_gamer')).toBeDefined();
    expect(screen.getByDisplayValue('Coleccionista retro y de PC.')).toBeDefined();
    expect(screen.getByText('28/280')).toBeDefined();

    // No existe el antiguo input de URL manual
    expect(screen.queryByLabelText(/url de foto de perfil/i)).toBeNull();

    // Existen botones accesibles de cambiar y quitar foto
    expect(
      screen.getByRole('button', { name: /cambiar foto de perfil/i })
    ).toBeDefined();
    expect(screen.getByRole('button', { name: /cambiar foto$/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /quitar foto/i })).toBeDefined();
  });

  it('triggers hidden file input when clicking pencil avatar button or Cambiar foto', () => {
    render(<ProfileSettingsDialog open={true} onOpenChange={vi.fn()} />);

    const fileInput = screen.getByLabelText(
      /seleccionar archivo de foto de perfil/i
    ) as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});

    fireEvent.click(
      screen.getByRole('button', { name: /cambiar foto de perfil/i })
    );
    expect(clickSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /cambiar foto$/i }));
    expect(clickSpy).toHaveBeenCalledTimes(2);

    clickSpy.mockRestore();
  });

  it('validates file format and size when selecting an avatar image', () => {
    render(<ProfileSettingsDialog open={true} onOpenChange={vi.fn()} />);

    const fileInput = screen.getByLabelText(
      /seleccionar archivo de foto de perfil/i
    );

    // Formato no permitido
    const gifFile = new File(['gif'], 'avatar.gif', { type: 'image/gif' });
    fireEvent.change(fileInput, { target: { files: [gifFile] } });
    expect(screen.getByRole('alert').textContent).toMatch(/formato no compatible/i);

    // Archivo demasiado grande (> 3 MB)
    const bigFile = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(bigFile, 'size', {
      value: MAX_AVATAR_FILE_SIZE_BYTES + 100,
    });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(screen.getByRole('alert').textContent).toMatch(/3 mb/i);
  });

  it('previews selected valid image and uploads it on save', async () => {
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn().mockReturnValue('blob:local-preview-1');
    URL.revokeObjectURL = vi.fn();

    const handleOpenChange = vi.fn();
    try {
      render(<ProfileSettingsDialog open={true} onOpenChange={handleOpenChange} />);

      const fileInput = screen.getByLabelText(
        /seleccionar archivo de foto de perfil/i
      );
      const validFile = new File(['png-bytes'], 'avatar.png', {
        type: 'image/png',
      });
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      expect(URL.createObjectURL).toHaveBeenCalledWith(validFile);
      const previewImg = screen.getByAltText(/avatar de alex gamer/i);
      expect(previewImg.getAttribute('src')).toBe('blob:local-preview-1');

      const saveButton = screen.getByRole('button', {
        name: /guardar cambios/i,
      });
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockUploadUserAvatar).toHaveBeenCalledWith('user-123', validFile);
        expect(mockSaveProfile).toHaveBeenCalledWith({
          username: 'alex_gamer',
          displayName: 'Alex Gamer',
          avatarUrl:
            'https://proj.supabase.co/storage/v1/object/public/avatars/user-123/avatar.webp?v=999',
          bio: 'Coleccionista retro y de PC.',
          isPublic: true,
        });
      });

      expect(handleOpenChange).toHaveBeenCalledWith(false);
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it('clears avatarUrl to null when clicking Quitar foto and saving', async () => {
    const handleOpenChange = vi.fn();
    render(<ProfileSettingsDialog open={true} onOpenChange={handleOpenChange} />);

    fireEvent.click(screen.getByRole('button', { name: /quitar foto/i }));
    expect(screen.queryByRole('button', { name: /quitar foto/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }));

    await waitFor(() => {
      expect(mockUploadUserAvatar).not.toHaveBeenCalled();
      expect(mockSaveProfile).toHaveBeenCalledWith({
        username: 'alex_gamer',
        displayName: 'Alex Gamer',
        avatarUrl: null,
        bio: 'Coleccionista retro y de PC.',
        isPublic: true,
      });
    });
  });

  it('shows validation error when username is invalid', () => {
    render(<ProfileSettingsDialog open={true} onOpenChange={vi.fn()} />);

    const usernameInput = screen.getByDisplayValue('alex_gamer');
    fireEvent.change(usernameInput, { target: { value: 'AB' } });

    expect(
      screen.getByText(/el nombre de usuario debe tener al menos 3 caracteres/i)
    ).toBeDefined();

    const saveButton = screen.getByRole('button', { name: /guardar cambios/i });
    expect(saveButton.hasAttribute('disabled')).toBe(true);
  });

  it('toggles isPublic switch accessible state and emits info toast only when switching to private', () => {
    render(<ProfileSettingsDialog open={true} onOpenChange={vi.fn()} />);

    const switchBtn = screen.getByRole('switch');
    expect(switchBtn.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(switchBtn);
    expect(switchBtn.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(/perfil privado/i)).toBeDefined();
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(
      'Perfil privado: solo tus amigos aceptados podrán ver tus colecciones públicas.'
    );

    fireEvent.click(switchBtn);
    expect(switchBtn.getAttribute('aria-checked')).toBe('true');
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it('submits updated profile and calls onOpenChange(false) on success', async () => {
    const handleOpenChange = vi.fn();
    render(<ProfileSettingsDialog open={true} onOpenChange={handleOpenChange} />);

    const nameInput = screen.getByDisplayValue('Alex Gamer');
    fireEvent.change(nameInput, { target: { value: 'Alexander The Great' } });

    const saveButton = screen.getByRole('button', { name: /guardar cambios/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveProfile).toHaveBeenCalledWith({
        username: 'alex_gamer',
        displayName: 'Alexander The Great',
        avatarUrl: 'https://example.com/alex.jpg',
        bio: 'Coleccionista retro y de PC.',
        isPublic: true,
      });
    });

    expect(handleOpenChange).toHaveBeenCalledWith(false);
  });

  it('displays form error when saveProfile fails', async () => {
    mockSaveProfile.mockResolvedValue({
      success: false,
      error: 'El nombre de usuario ya está en uso.',
    });

    render(<ProfileSettingsDialog open={true} onOpenChange={vi.fn()} />);

    const saveButton = screen.getByRole('button', { name: /guardar cambios/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(
        screen.getByText('El nombre de usuario ya está en uso.')
      ).toBeDefined();
    });
  });
});
