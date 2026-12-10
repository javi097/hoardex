import {
  CheckCircle2,
  Download,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { PwaPlatform } from '@/hooks/usePwaInstall';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platform?: PwaPlatform;
}

/**
 * Guía visual paso a paso para añadir Hoardex a la pantalla de inicio en iOS, Android o escritorio.
 */
export function IosInstallGuideModal({
  open,
  onOpenChange,
  platform = 'ios',
}: Props) {
  const isAndroid = platform === 'android';
  const isDesktop = platform === 'desktop';

  const title = isAndroid
    ? 'Instala Hoardex en tu Android'
    : isDesktop
      ? 'Instala Hoardex en tu ordenador'
      : 'Instala Hoardex en tu iPhone o iPad';

  const description = isDesktop
    ? 'Instala Hoardex como aplicación de escritorio en 3 pasos rápidos para abrirla en su propia ventana.'
    : 'Añade Hoardex a tu pantalla de inicio en 3 pasos rápidos para abrirla a pantalla completa sin barras de navegador.';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-md p-6 sm:rounded-2xl">
        <DialogHeader className="items-center text-center sm:text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            {isDesktop ? (
              <Monitor className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Smartphone className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <DialogTitle className="font-heading text-xl font-bold tracking-tight">
            {title}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground leading-relaxed pt-1">
            {description}
          </DialogDescription>
        </DialogHeader>

        {isAndroid ? (
          <ol className="space-y-3 py-1 text-left">
            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">
                  1. Abre el menú ⋮ del navegador
                </strong>{' '}
                arriba a la derecha (Chrome, Edge o Samsung Internet).
              </p>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Download className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">2. Pulsa</strong> «Instalar
                aplicación» o «Añadir a pantalla de inicio».
              </p>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">
                  3. Confirma en «Instalar»
                </strong>{' '}
                para abrir Hoardex con su icono propio y a pantalla completa.
              </p>
            </li>
          </ol>
        ) : isDesktop ? (
          <ol className="space-y-3 py-1 text-left">
            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">
                  1. Abre el menú del navegador
                </strong>{' '}
                (⋮ o ⋯ arriba a la derecha) o el icono de instalar en la barra
                de direcciones.
              </p>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Download className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">2. Elige</strong> «Instalar
                Hoardex» o «Aplicaciones → Instalar este sitio como aplicación».
              </p>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">3. Pulsa «Instalar»</strong>{' '}
                para acceder a Hoardex directamente desde tu escritorio.
              </p>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 py-1 text-left">
            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Share className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">1. Pulsa Compartir</strong> en
                la barra inferior de Safari (o en la barra superior si usas
                Chrome en iOS).
              </p>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <PlusSquare className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">2. Desliza y elige</strong>{' '}
                «Añadir a pantalla de inicio».
              </p>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
                <strong className="font-semibold">3. Pulsa «Añadir»</strong>{' '}
                arriba a la derecha para abrir Hoardex con su icono propio y a
                pantalla completa.
              </p>
            </li>
          </ol>
        )}

        <DialogFooter className="sm:justify-center pt-1">
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto min-w-36 font-medium"
          >
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
