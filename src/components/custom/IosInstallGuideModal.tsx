import { CheckCircle2, PlusSquare, Share, Smartphone } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Guía visual paso a paso para añadir Hoardex a la pantalla de inicio en iPhone/iPad (iOS).
 */
export function IosInstallGuideModal({ open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-md p-6 sm:rounded-2xl">
        <DialogHeader className="items-center text-center sm:text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <Smartphone className="h-6 w-6" aria-hidden="true" />
          </div>
          <DialogTitle className="font-heading text-xl font-bold tracking-tight">
            Instala Hoardex en tu iPhone o iPad
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground leading-relaxed pt-1">
            Añade Hoardex a tu pantalla de inicio en 3 pasos rápidos para abrirla
            a pantalla completa sin barras de navegador.
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-3 py-1 text-left">
          <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Share className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="text-xs sm:text-sm text-foreground/95 leading-snug">
              <strong className="font-semibold">1. Pulsa Compartir</strong> en la
              barra inferior de Safari (o en la barra superior si usas Chrome en
              iOS).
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
