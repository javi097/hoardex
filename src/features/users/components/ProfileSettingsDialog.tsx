import {
  useState,
  useRef,
  useEffect,
  type FormEvent,
  type ChangeEvent,
} from 'react';
import { Loader2, Pencil, Trash2, Upload, UserCog } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useProfile } from '../hooks/useProfile';
import { validateUsername } from '../core/profiles';
import { uploadUserAvatar, validateAvatarFile } from '../core/avatarUpload';
import { FramedAvatar } from './FramedAvatar';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import { persistEquippedRewardsToCloud } from '@/features/sync/core/cosmeticsSync';
import { cn } from '@/lib/utils';
import type { Profile, UpdateProfileParams } from '@/interfaces/user.interface';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface FormProps {
  profile: Profile | null;
  onSave: (
    params: UpdateProfileParams
  ) => Promise<{ success: boolean; error?: string }>;
  onClose: () => void;
}

function ProfileSettingsForm({ profile, onSave, onClose }: FormProps) {
  const [username, setUsername] = useState(profile?.username ?? '');
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [savedAvatarUrl, setSavedAvatarUrl] = useState<string | null>(
    profile?.avatarUrl ?? null
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [isPublic, setIsPublic] = useState(profile?.isPublic ?? true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const equippedFrameId = useGamificationStore((state) => state.equippedFrameId);
  const equippedPresetAvatarId = useGamificationStore(
    (state) => state.equippedPresetAvatarId
  );
  const equipPresetAvatar = useGamificationStore(
    (state) => state.equipPresetAvatar
  );

  // Limpiar ObjectURL al desmontar o al cambiar la previsualización
  useEffect(() => {
    return () => {
      if (previewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Validación reactiva de username
  const usernameValidation = validateUsername(username);
  const displayedAvatarUrl = previewUrl ?? savedAvatarUrl;
  const hasAvatar = Boolean(displayedAvatarUrl);

  const handleTriggerFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateAvatarFile(file);
    if (!validation.isValid) {
      setFormError(validation.error ?? 'Archivo de imagen no válido.');
      e.target.value = '';
      return;
    }

    const nextPreview =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : null;

    setPendingFile(file);
    setPreviewUrl(nextPreview);
    setFormError(null);
  };

  const handleRemovePhoto = () => {
    setPendingFile(null);
    setPreviewUrl(null);
    setSavedAvatarUrl(null);
    setFormError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!usernameValidation.isValid) {
      setFormError(usernameValidation.error ?? 'Nombre de usuario inválido.');
      return;
    }

    const trimmedDisplayName = displayName.trim();
    if (!trimmedDisplayName || trimmedDisplayName.length > 50) {
      setFormError(
        'El nombre para mostrar debe tener entre 1 y 50 caracteres.'
      );
      return;
    }

    if (bio.length > 280) {
      setFormError('La biografía no puede superar los 280 caracteres.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      let finalAvatarUrl = savedAvatarUrl;

      if (pendingFile) {
        if (!profile?.id) {
          throw new Error(
            'No se pudo identificar tu cuenta para subir la foto de perfil.'
          );
        }
        finalAvatarUrl = await uploadUserAvatar(profile.id, pendingFile);
      }

      const result = await onSave({
        username: username.trim().toLowerCase(),
        displayName: trimmedDisplayName,
        avatarUrl: finalAvatarUrl,
        bio: bio.trim() || undefined,
        isPublic,
      });

      if (result.success) {
        if (pendingFile) {
          equipPresetAvatar(null);
          const latest = useGamificationStore.getState();
          void persistEquippedRewardsToCloud({
            equippedFrameId: latest.equippedFrameId,
            equippedTitleId: latest.equippedTitleId,
            equippedPresetAvatarId: latest.equippedPresetAvatarId,
          });
        }
        onClose();
      } else {
        setFormError(result.error ?? 'No se pudo guardar el perfil.');
      }
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Error inesperado al guardar el perfil.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-1 flex-col min-h-0"
    >
      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3.5 space-y-3">
        {/* Input oculto de selección de avatar */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          disabled={isSubmitting}
          aria-label="Seleccionar archivo de foto de perfil"
          className="hidden"
        />

        {/* Cabecera interactiva compacta con avatar, lápiz flotante y controles de foto */}
        <div className="flex items-center gap-3.5 rounded-xl border border-border/60 bg-muted/30 p-3">
          <button
            type="button"
            onClick={handleTriggerFilePicker}
            disabled={isSubmitting}
            aria-label="Cambiar foto de perfil"
            className="group relative shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <FramedAvatar
              avatarUrl={displayedAvatarUrl}
              displayName={displayName || 'Usuario'}
              username={username}
              frameId={equippedFrameId}
              presetAvatarId={previewUrl ? null : equippedPresetAvatarId}
              size="lg"
              className="transition-opacity group-hover:opacity-85"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-sm transition-transform group-hover:scale-105"
            >
              <Pencil className="h-3 w-3" />
            </span>
          </button>

          <div className="space-y-1 min-w-0 flex-1">
            <div>
              <p className="truncate font-heading text-sm font-bold text-foreground">
                {displayName || 'Tu nombre'}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                @{username || 'usuario'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleTriggerFilePicker}
                disabled={isSubmitting}
                className="gap-1.5"
              >
                <Upload className="h-3 w-3" />
                <span>Cambiar foto</span>
              </Button>

              {hasAvatar && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={handleRemovePhoto}
                  disabled={isSubmitting}
                  className="gap-1 text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Quitar foto</span>
                </Button>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground">
              JPG, PNG o WebP · Máx. 3 MB
            </p>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs sm:text-sm text-destructive"
          >
            {formError}
          </div>
        )}

        {/* Nombre para mostrar */}
        <div className="space-y-1">
          <Label htmlFor="profile-display-name">Nombre para mostrar *</Label>
          <Input
            id="profile-display-name"
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="Tu nombre o alias"
            maxLength={50}
            required
            disabled={isSubmitting}
          />
        </div>

        {/* Identificador @username */}
        <div className="space-y-1">
          <Label htmlFor="profile-username">
            Identificador único (@username) *
          </Label>
          <div className="relative flex items-center">
            <span className="absolute left-3 text-sm font-semibold text-muted-foreground select-none">
              @
            </span>
            <Input
              id="profile-username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value.toLowerCase().trim());
                if (formError) setFormError(null);
              }}
              placeholder="tu_usuario"
              className="pl-8"
              maxLength={20}
              required
              disabled={isSubmitting}
              aria-describedby="username-hint username-error"
            />
          </div>
          {!usernameValidation.isValid && username.length > 0 && (
            <p id="username-error" role="alert" className="text-xs text-destructive">
              {usernameValidation.error}
            </p>
          )}
          <p id="username-hint" className="text-2xs text-muted-foreground leading-snug">
            Nota: Si cambias tu nombre de usuario, los enlaces anteriores a tu
            perfil dejarán de funcionar.
          </p>
        </div>

        {/* Biografía */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="profile-bio">Biografía (opcional)</Label>
            <span
              className={cn(
                'text-2xs',
                bio.length > 260
                  ? 'text-amber-500 font-semibold'
                  : 'text-muted-foreground'
              )}
            >
              {bio.length}/280
            </span>
          </div>
          <textarea
            id="profile-bio"
            value={bio}
            onChange={(e) => {
              setBio(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="Cuéntanos qué coleccionas..."
            maxLength={280}
            rows={2}
            disabled={isSubmitting}
            className="w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 text-base md:text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        {/* Interruptor de Visibilidad */}
        <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 p-2.5">
          <div className="space-y-0.5 pr-2">
            <Label
              htmlFor="profile-public-switch"
              className="text-sm font-semibold cursor-pointer"
            >
              {isPublic ? 'Perfil público' : 'Perfil privado'}
            </Label>
            <p className="text-xs text-muted-foreground leading-snug">
              {isPublic
                ? `Cualquier visitante podrá ver tus colecciones públicas y logros en /u/${
                    username || '...'
                  }`
                : 'Tu perfil y biblioteca no serán visibles para visitantes externos.'}
            </p>
          </div>
          <button
            type="button"
            id="profile-public-switch"
            role="switch"
            aria-checked={isPublic}
            aria-label={
              isPublic ? 'Cambiar a perfil privado' : 'Cambiar a perfil público'
            }
            onClick={() => {
              const nextIsPublic = !isPublic;
              setIsPublic(nextIsPublic);
              if (isPublic && !nextIsPublic) {
                toast.info(
                  'Perfil privado: solo tus amigos aceptados podrán ver tus colecciones públicas.'
                );
              }
            }}
            disabled={isSubmitting}
            className={cn(
              'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              isPublic ? 'bg-primary' : 'bg-muted-foreground/30'
            )}
          >
            <span
              className={cn(
                'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-background shadow-lg ring-0 transition duration-200 ease-in-out',
                isPublic ? 'translate-x-5' : 'translate-x-0'
              )}
            />
          </button>
        </div>
      </div>

      {/* Pie fijo siempre visible con botones de acción */}
      <div className="shrink-0 flex items-center justify-end gap-2 border-t border-border/60 bg-background px-5 py-3.5">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isSubmitting}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || !usernameValidation.isValid}
          className="gap-2 font-medium"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Guardando...</span>
            </>
          ) : (
            <span>Guardar cambios</span>
          )}
        </Button>
      </div>
    </form>
  );
}

/**
 * Diálogo modal accesible para editar datos de perfil y privacidad.
 */
export function ProfileSettingsDialog({ open, onOpenChange }: Props) {
  const { profile, saveProfile } = useProfile();

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-md max-h-[88dvh] rounded-2xl flex flex-col overflow-hidden p-0 gap-0"
        role="dialog"
        aria-modal="true"
      >
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 text-left">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <UserCog className="h-4 w-4" />
            </div>
            <DialogTitle className="font-heading text-lg font-bold tracking-tight">
              Editar perfil
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
            Personaliza tu identidad de coleccionista y la visibilidad de tu
            biblioteca.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <ProfileSettingsForm
            key={profile?.id ?? 'profile-form'}
            profile={profile}
            onSave={saveProfile}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
