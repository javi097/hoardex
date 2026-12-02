import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  className?: string;
  compactOnMobile?: boolean;
}

/**
 * Botón táctil de navegación para regresar a la vista principal de colecciones.
 */
export function BackToCollectionsLink({
  className,
  compactOnMobile = false,
}: Props) {
  return (
    <Link
      to="/"
      aria-label="Volver a colecciones"
      className={cn(
        'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border whitespace-nowrap transition-all active:scale-[0.98]',
        'bg-white text-zinc-900 border-zinc-300 shadow-sm hover:bg-zinc-100 hover:border-zinc-400',
        'dark:bg-zinc-900/90 dark:text-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800 dark:hover:border-zinc-700',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
      {compactOnMobile ? (
        <>
          <span className="sm:hidden">Colecciones</span>
          <span className="hidden sm:inline">Volver a colecciones</span>
        </>
      ) : (
        <span>Volver a colecciones</span>
      )}
    </Link>
  );
}
