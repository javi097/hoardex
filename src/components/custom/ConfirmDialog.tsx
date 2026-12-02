import { AlertTriangle, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  onCancel?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  onCancel,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
}: Props) {
  const handleCancel = () => {
    onCancel?.();
    onOpenChange(false);
  };

  const handleConfirm = () => {
    onConfirm();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        role="alertdialog"
        className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-6"
      >
        <div className="flex flex-col items-center text-center">
          <div
            className={cn(
              'mb-3 flex h-12 w-12 items-center justify-center rounded-full',
              destructive
                ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-400'
                : 'bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400'
            )}
          >
            {destructive ? (
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            )}
          </div>

          <DialogHeader className="items-center text-center sm:text-center space-y-1.5">
            <DialogTitle className="font-heading text-lg font-bold tracking-tight">
              {title}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
              {description}
            </DialogDescription>
          </DialogHeader>
        </div>

        <DialogFooter className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:gap-2.5 sm:space-x-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            className="w-full sm:flex-1 border-zinc-200 dark:border-zinc-700"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            onClick={handleConfirm}
            className={cn(
              'w-full sm:flex-1 font-medium',
              destructive &&
                'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700'
            )}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
