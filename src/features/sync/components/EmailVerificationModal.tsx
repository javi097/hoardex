import { MailCheck } from 'lucide-react';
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
  email: string | null;
  onOpenChange: (open: boolean) => void;
}

/**
 * Modal informativo mostrado tras completar un registro manual con correo
 * electrónico, indicando el envío del enlace de verificación y recordatorio de spam.
 */
export function EmailVerificationModal({ open, email, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-md p-6 sm:rounded-2xl">
        <DialogHeader className="items-center text-center sm:text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <DialogTitle className="font-heading text-xl font-bold tracking-tight">
            Revisa tu correo electrónico
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground leading-relaxed pt-1">
            Hemos enviado un enlace de verificación{' '}
            {email ? (
              <>
                a <strong className="font-semibold text-foreground">{email}</strong>
              </>
            ) : (
              'a tu dirección de correo electrónico'
            )}{' '}
            para confirmar tu cuenta y activar la sincronización en la nube.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
          Si no ves el mensaje en tu bandeja de entrada en unos minutos, recuerda
          revisar también la carpeta de <strong>spam</strong> o correo no
          deseado.
        </div>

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
