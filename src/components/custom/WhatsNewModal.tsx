import { Sparkles } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { APP_STAGE, APP_VERSION } from '@/config/version';
import type { ChangelogEntry } from '@/config/changelog';

export interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly ChangelogEntry[];
  currentVersion?: string;
  onAcknowledge?: () => void;
}

/**
 * Modal de novedades ("¿Qué hay de nuevo?") en lenguaje cercano y sin tecnicismos.
 * Muestra las mejoras de la versión actual o acumuladas desde la última visita.
 */
export function WhatsNewModal({
  open,
  onOpenChange,
  entries,
  currentVersion = APP_VERSION,
  onAcknowledge,
}: Props) {
  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      onAcknowledge?.();
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-lg max-h-[85dvh] flex flex-col overflow-hidden p-0 gap-0 rounded-2xl">
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 text-left bg-gradient-to-br from-indigo-500/10 via-background to-background">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <DialogTitle className="font-heading text-lg sm:text-xl font-extrabold tracking-tight">
              ¿Qué hay de nuevo?
            </DialogTitle>
            <Badge
              variant="secondary"
              className="rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              {APP_STAGE} · v{currentVersion}
            </Badge>
          </div>
          <DialogDescription className="text-xs sm:text-sm text-muted-foreground pt-1">
            {entries.length > 1
              ? 'Esto es todo lo nuevo que hemos preparado desde tu última visita.'
              : 'Descubre las últimas mejoras pensadas para hacer tu colección más cómoda y divertida.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
          {entries.map((entry) => (
            <section
              key={entry.version}
              aria-label={`Novedades de la versión ${entry.version}`}
              className="space-y-3"
            >
              {entries.length > 1 && (
                <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5">
                  <span className="font-heading text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Versión {entry.version} · {entry.title}
                  </span>
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    {entry.date}
                  </span>
                </div>
              )}

              <ul className="space-y-2.5">
                {entry.highlights.map((highlight) => (
                  <li
                    key={`${entry.version}:${highlight.title}`}
                    className="flex items-start gap-3 rounded-xl border border-border/60 bg-muted/30 p-3"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background border border-border/50 text-base shadow-2xs"
                    >
                      {highlight.emoji}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="font-heading text-sm font-bold text-foreground leading-snug">
                        {highlight.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                        {highlight.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <DialogFooter className="shrink-0 border-t border-border/60 bg-background px-5 py-3.5">
          <Button
            type="button"
            onClick={() => handleClose(false)}
            className="w-full sm:w-auto font-semibold"
          >
            ¡Genial, entendido!
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
