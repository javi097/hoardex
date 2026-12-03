import {
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router';
import {
  Archive,
  Boxes,
  CheckCircle2,
  Crown,
  Flame,
  Heart,
  Layers,
  Medal,
  MessageCircle,
  MessageSquareText,
  PackagePlus,
  PenTool,
  Sparkles,
  Trash2,
  Trophy,
  type LucideProps,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CoverImage,
  type CoverOrientation,
} from '@/components/custom/CoverImage';
import { StarRating } from '@/components/custom/StarRating';
import { FramedAvatar } from '@/features/users/components/FramedAvatar';
import { useGamificationStore } from '@/features/gamification/store/gamification.store';
import {
  getEquippedTitleLabel,
  getRewardById,
} from '@/features/gamification/core/rewards';
import { CollectionIcon } from '@/lib/icons';
import { cn } from '@/lib/utils';
import {
  SocialItemDetailModal,
  type SocialItemDetailTarget,
} from './SocialItemDetailModal';
import {
  COMMENT_MAX_LENGTH,
  validateCommentContent,
} from '../core/interactions';
import type {
  FeedEventInteractions,
  SocialFeedEvent,
} from '@/interfaces/social.interface';
import type { AchievementTier } from '@/interfaces/gamification.interface';

export interface Props {
  event: SocialFeedEvent;
  interactions?: FeedEventInteractions;
  currentUserId?: string | null;
  isLikePending?: boolean;
  defaultCommentsOpen?: boolean;
  isHighlighted?: boolean;
  onToggleLike?: (eventId: string, targetOwnerId: string) => void;
  onAddComment?: (
    eventId: string,
    targetOwnerId: string,
    content: string
  ) => Promise<boolean>;
  onDeleteComment?: (eventId: string, commentId: string) => Promise<boolean>;
  className?: string;
}

const ACHIEVEMENT_ICON_MAP: Record<string, ComponentType<LucideProps>> = {
  PackagePlus,
  Layers,
  Archive,
  CheckCircle2,
  Trophy,
  PenTool,
  MessageSquareText,
  Boxes,
  Crown,
  Flame,
  Sparkles,
  Medal,
};

const TIER_STYLES: Record<
  AchievementTier,
  { label: string; badgeClass: string; boxClass: string; iconClass: string }
> = {
  bronze: {
    label: 'Bronce',
    badgeClass:
      'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-600/30',
    boxClass:
      'border-amber-600/35 bg-amber-50/90 dark:border-amber-500/30 dark:bg-amber-500/10',
    iconClass:
      'bg-amber-500/20 text-amber-700 dark:text-amber-400',
  },
  silver: {
    label: 'Plata',
    badgeClass:
      'bg-slate-500/15 text-slate-800 dark:text-slate-300 border-slate-500/30',
    boxClass:
      'border-slate-400/50 bg-slate-100/90 dark:border-slate-400/35 dark:bg-slate-500/10',
    iconClass:
      'bg-slate-500/20 text-slate-700 dark:text-slate-300',
  },
  gold: {
    label: 'Oro',
    badgeClass:
      'bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 border-yellow-600/35',
    boxClass:
      'border-yellow-500/45 bg-yellow-50/90 dark:border-yellow-500/35 dark:bg-yellow-500/10',
    iconClass:
      'bg-yellow-500/25 text-yellow-700 dark:text-yellow-400',
  },
  platinum: {
    label: 'Platino',
    badgeClass:
      'bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border-cyan-600/35',
    boxClass:
      'border-cyan-500/45 bg-cyan-50/90 dark:border-cyan-500/35 dark:bg-cyan-500/10',
    iconClass:
      'bg-cyan-500/20 text-cyan-700 dark:text-cyan-400',
  },
};

function formatReadableDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getActionLabel(type: SocialFeedEvent['type']): string {
  switch (type) {
    case 'item_completed':
      return 'completó';
    case 'item_added':
      return 'añadió';
    case 'achievement_unlocked':
      return 'desbloqueó el logro';
  }
}

function renderCollectionPill(
  collection: NonNullable<SocialFeedEvent['collection']>,
  extraClassName?: string,
  unclippedLabel = false
) {
  return (
    <div
      className={cn(
        'items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-100/80 dark:border-border/70 dark:bg-muted/40 px-2.5 py-0.5 text-2xs font-medium text-foreground',
        extraClassName ?? 'inline-flex'
      )}
    >
      <span
        className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm text-white"
        style={{ backgroundColor: collection.accentColor }}
      >
        <CollectionIcon name={collection.icon} className="h-2.5 w-2.5" />
      </span>
      <span className={unclippedLabel ? 'whitespace-nowrap' : 'truncate max-w-[180px]'}>
        {collection.name}
      </span>
    </div>
  );
}

/**
 * Tarjeta editorial estilo Letterboxd para mostrar un evento público del feed social
 * con barra de reacciones ("Me gusta") e hilo colapsable de comentarios cortos.
 */
export function SocialFeedCard({
  event,
  interactions,
  currentUserId = null,
  isLikePending = false,
  defaultCommentsOpen = false,
  isHighlighted = false,
  onToggleLike,
  onAddComment,
  onDeleteComment,
  className,
}: Props) {
  const [prevHighlighted, setPrevHighlighted] = useState(isHighlighted);
  const [isCommentsOpen, setIsCommentsOpen] = useState(defaultCommentsOpen);
  const [prevCoverUrl, setPrevCoverUrl] = useState(event.item?.coverUrl);
  const [coverOrientation, setCoverOrientation] =
    useState<CoverOrientation | null>(null);

  if (event.item?.coverUrl !== prevCoverUrl) {
    setPrevCoverUrl(event.item?.coverUrl);
    setCoverOrientation(null);
  }
  const equippedFrameId = useGamificationStore((state) => state.equippedFrameId);
  const equippedTitleId = useGamificationStore((state) => state.equippedTitleId);
  const totalXp = useGamificationStore((state) => state.totalXp);
  const equippedPresetAvatarId = useGamificationStore(
    (state) => state.equippedPresetAvatarId
  );
  const isOwnEvent = Boolean(currentUserId && event.author.id === currentUserId);
  const resolvedFrameId = isOwnEvent
    ? equippedFrameId
    : (event.author.equippedFrameId ?? undefined);
  const resolvedPresetAvatarId = isOwnEvent
    ? equippedPresetAvatarId
    : (event.author.equippedPresetAvatarId ?? undefined);
  const authorEquippedTitle = isOwnEvent
    ? equippedTitleId !== 'title_initiated'
      ? getEquippedTitleLabel(equippedTitleId, totalXp)
      : null
    : event.author.equippedTitleId &&
        event.author.equippedTitleId !== 'title_initiated'
      ? (getRewardById(event.author.equippedTitleId)?.name ?? null)
      : null;

  if (isHighlighted !== prevHighlighted) {
    setPrevHighlighted(isHighlighted);
    setIsCommentsOpen(isHighlighted);
  }

  const [commentDraft, setCommentDraft] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null
  );
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const detailTarget: SocialItemDetailTarget | null = event.item
    ? {
        id: event.item.id,
        title: event.item.title,
        subtitle: event.item.subtitle,
        releaseYear: event.item.releaseYear,
        externalId: event.item.externalId,
        coverUrl: event.item.coverUrl,
        fallbackCoverUrl:
          typeof event.item.meta?.fallbackCoverUrl === 'string'
            ? event.item.meta.fallbackCoverUrl
            : undefined,
        provider: event.collection?.provider,
        collectionName: event.collection?.name,
        collectionIcon: event.collection?.icon,
        collectionAccentColor: event.collection?.accentColor,
        meta: event.item.meta,
        rating: event.item.rating,
        notes: event.item.notes,
        statusLabel:
          event.type === 'item_completed' ? 'Completado' : 'Añadido',
        ownerName: event.author.displayName,
        ownerUsername: event.author.username,
      }
    : null;

  const profileUrl = `/u/${event.author.username}`;
  const actionLabel = getActionLabel(event.type);
  const formattedDate = formatReadableDate(event.timestamp);

  const likeCount = interactions?.likeCount ?? 0;
  const likedByMe = interactions?.likedByMe ?? false;
  const comments = interactions?.comments ?? [];

  const commentValidation = validateCommentContent(commentDraft);
  const trimmedLength = commentValidation.length;

  const submitComment = async () => {
    if (!onAddComment || !commentValidation.valid || isSubmittingComment) {
      return;
    }

    setIsSubmittingComment(true);
    try {
      const ok = await onAddComment(
        event.id,
        event.author.id,
        commentValidation.trimmed
      );
      if (ok) {
        setCommentDraft('');
      }
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleCommentSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitComment();
  };

  const handleCommentKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitComment();
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!onDeleteComment || deletingCommentId === commentId) return;
    setDeletingCommentId(commentId);
    try {
      await onDeleteComment(event.id, commentId);
    } finally {
      setDeletingCommentId(null);
    }
  };

  const commentsRegionId = `comments-${event.id}`;

  return (
    <article
      id={`event-${event.id}`}
      className={cn(
        'rounded-2xl border border-zinc-200 dark:border-border/80 bg-white dark:bg-card p-4 sm:p-5 shadow-sm transition-all hover:border-zinc-300 dark:hover:border-border hover:shadow-md',
        isHighlighted && 'ring-2 ring-primary/60 border-primary/60 bg-primary/5',
        className
      )}
    >
      {/* Cabecera del evento con autor y acción */}
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            to={profileUrl}
            className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Ver perfil de ${event.author.displayName}`}
          >
            <FramedAvatar
              avatarUrl={event.author.avatarUrl}
              displayName={event.author.displayName}
              username={event.author.username}
              frameId={resolvedFrameId}
              presetAvatarId={resolvedPresetAvatarId}
              size="sm"
            />
          </Link>

          <div className="text-xs sm:text-sm text-muted-foreground leading-snug min-w-0">
            <Link
              to={profileUrl}
              className="font-heading font-bold text-foreground hover:text-primary hover:underline"
            >
              {event.author.displayName}
            </Link>{' '}
            {authorEquippedTitle && (
              <>
                <Badge
                  variant="secondary"
                  className="align-middle bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] font-semibold px-1.5 py-0"
                >
                  {authorEquippedTitle}
                </Badge>{' '}
              </>
            )}
            <Link
              to={profileUrl}
              className="font-mono text-2xs sm:text-xs text-muted-foreground hover:text-foreground"
            >
              @{event.author.username}
            </Link>{' '}
            <span>{actionLabel}</span>
          </div>
        </div>

        {formattedDate && (
          <time
            dateTime={event.timestamp}
            className="shrink-0 text-2xs sm:text-xs text-muted-foreground whitespace-nowrap pt-0.5"
          >
            {formattedDate}
          </time>
        )}
      </header>

      {/* Cuerpo para eventos de catálogo (item_added / item_completed) */}
      {(event.type === 'item_added' || event.type === 'item_completed') &&
        event.item &&
        (() => {
          const hasRating =
            event.item.rating != null && event.item.rating > 0;
          const hasNotes = Boolean(event.item.notes?.trim());
          const showMobileBottomPill =
            coverOrientation === 'landscape' && (hasRating || hasNotes);

          return (
            <div
              data-feed-layout="compact"
              className="mt-3.5 flex items-start gap-3.5 sm:gap-4"
            >
              {coverOrientation === 'landscape' ? (
                <div className="w-28 sm:w-36 shrink-0 self-start flex flex-col gap-1.5">
                  <div
                    data-cover-orientation="landscape"
                    className="w-full aspect-video overflow-hidden rounded-xl bg-zinc-900/60 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setIsDetailOpen(true)}
                      aria-label={`Ver detalles de ${event.item.title}`}
                      className="group/cover block h-full w-full cursor-pointer text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
                    >
                      <CoverImage
                        src={event.item.coverUrl}
                        fallbackSrc={detailTarget?.fallbackCoverUrl}
                        alt={event.item.title}
                        aspectRatio="video"
                        fitMode="contain-blur"
                        onAspectDetected={setCoverOrientation}
                        className="h-full w-full transition-transform duration-200 group-hover/cover:scale-[1.03]"
                      />
                    </button>
                  </div>
                  {event.collection &&
                    showMobileBottomPill &&
                    renderCollectionPill(
                      event.collection,
                      'inline-flex sm:hidden w-max max-w-none text-[11px] px-2 py-0.5',
                      true
                    )}
                </div>
              ) : (
                <div
                  data-cover-orientation={coverOrientation ?? 'portrait'}
                  className="w-20 sm:w-24 shrink-0 self-start overflow-hidden rounded-lg bg-muted shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => setIsDetailOpen(true)}
                    aria-label={`Ver detalles de ${event.item.title}`}
                    className="group/cover block w-full cursor-pointer text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                  >
                    <CoverImage
                      src={event.item.coverUrl}
                      fallbackSrc={detailTarget?.fallbackCoverUrl}
                      alt={event.item.title}
                      aspectRatio={
                        coverOrientation === 'square' ? 'square' : 'portrait'
                      }
                      fitMode="auto"
                      onAspectDetected={setCoverOrientation}
                      className="w-full transition-transform duration-200 group-hover/cover:scale-[1.03]"
                    />
                  </button>
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                {event.collection &&
                  renderCollectionPill(
                    event.collection,
                    showMobileBottomPill
                      ? 'hidden sm:inline-flex'
                      : 'inline-flex'
                  )}

                <h3 className="font-heading text-base sm:text-lg font-bold tracking-tight text-foreground leading-snug">
                  <button
                    type="button"
                    onClick={() => setIsDetailOpen(true)}
                    aria-label={`Abrir ficha de ${event.item.title}`}
                    className="text-left cursor-pointer hover:text-primary hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors"
                  >
                    {event.item.title}
                  </button>
                </h3>

                {hasRating && (
                  <div className="flex items-center">
                    <StarRating
                      value={event.item.rating}
                      readonly
                      size="sm"
                    />
                  </div>
                )}

                {hasNotes && (
                  <blockquote className="rounded-lg border border-zinc-200/80 border-l-3 border-l-primary/70 dark:border-border/50 dark:border-l-primary/60 bg-zinc-50 dark:bg-muted/45 px-3 py-2 text-xs sm:text-sm text-foreground italic leading-relaxed">
                    &ldquo;{event.item.notes}&rdquo;
                  </blockquote>
                )}
              </div>
            </div>
          );
        })()}

      {/* Cuerpo para logros desbloqueados */}
      {event.type === 'achievement_unlocked' && event.achievement && (
        <div
          className={cn(
            'mt-3.5 flex items-start gap-3.5 rounded-xl border p-3.5 shadow-2xs',
            TIER_STYLES[event.achievement.tier].boxClass
          )}
        >
          {(() => {
            const IconComp =
              ACHIEVEMENT_ICON_MAP[event.achievement.icon] ?? Trophy;
            const tierStyle = TIER_STYLES[event.achievement.tier];
            return (
              <>
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    tierStyle.iconClass
                  )}
                >
                  <IconComp className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-heading text-sm sm:text-base font-bold text-foreground">
                      {event.achievement.title}
                    </h3>
                    <Badge
                      variant="outline"
                      className={cn('text-2xs py-0', tierStyle.badgeClass)}
                    >
                      {tierStyle.label}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {event.achievement.description}
                  </p>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Barra inferior de reacciones y comentarios */}
      <footer className="border-t border-border/50 pt-3 mt-3 flex items-center gap-2">
        <button
          type="button"
          aria-pressed={likedByMe}
          aria-label={
            likeCount > 0
              ? `${likedByMe ? 'Quitar Me gusta' : 'Me gusta'} (${likeCount})`
              : likedByMe
                ? 'Quitar Me gusta'
                : 'Me gusta'
          }
          disabled={isLikePending}
          onClick={() => onToggleLike?.(event.id, event.author.id)}
          className={cn(
            'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed',
            likedByMe
              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15'
              : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
          )}
        >
          <Heart
            className={cn(
              'h-4 w-4 transition-transform',
              likedByMe && 'fill-rose-500 text-rose-500 scale-110'
            )}
            aria-hidden="true"
          />
          <span>Me gusta</span>
          {likeCount > 0 && (
            <span className="tabular-nums font-semibold">{likeCount}</span>
          )}
        </button>

        <button
          type="button"
          aria-expanded={isCommentsOpen}
          aria-controls={commentsRegionId}
          aria-label={
            comments.length > 0 ? `Comentar (${comments.length})` : 'Comentar'
          }
          onClick={() => setIsCommentsOpen((prev) => !prev)}
          className={cn(
            'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
            isCommentsOpen
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
          )}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>Comentar</span>
          {comments.length > 0 && (
            <span className="tabular-nums font-semibold">
              {comments.length}
            </span>
          )}
        </button>
      </footer>

      {/* Hilo colapsable de comentarios */}
      {isCommentsOpen && (
        <section
          id={commentsRegionId}
          aria-label="Comentarios"
          className="mt-3 space-y-3 border-t border-border/40 pt-3"
        >
          {comments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Sé el primero en comentar.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {comments.map((comment) => {
                const authorDisplayName =
                  comment.author?.displayName ?? 'Coleccionista';
                const authorUsername =
                  comment.author?.username ?? 'coleccionista';
                const authorAvatarUrl = comment.author?.avatarUrl ?? null;
                const authorProfileUrl = `/u/${authorUsername}`;
                const commentDate = formatReadableDate(comment.createdAt);
                const isOwnComment =
                  currentUserId !== null && comment.userId === currentUserId;

                return (
                  <li
                    key={comment.id}
                    className="flex items-start gap-2.5 rounded-xl border border-zinc-200/70 dark:border-border/50 bg-zinc-100/80 dark:bg-muted/40 px-3 py-2.5"
                  >
                    <Link
                      to={authorProfileUrl}
                      className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Ver perfil de ${authorDisplayName}`}
                    >
                      <FramedAvatar
                        avatarUrl={authorAvatarUrl}
                        displayName={authorDisplayName}
                        username={authorUsername}
                        frameId={isOwnComment ? equippedFrameId : undefined}
                        presetAvatarId={isOwnComment ? equippedPresetAvatarId : undefined}
                        size="sm"
                      />
                    </Link>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs min-w-0">
                          <Link
                            to={authorProfileUrl}
                            className="font-heading font-bold text-foreground hover:text-primary hover:underline truncate"
                          >
                            {authorDisplayName}
                          </Link>
                          <Link
                            to={authorProfileUrl}
                            className="font-mono text-2xs text-muted-foreground hover:text-foreground truncate"
                          >
                            @{authorUsername}
                          </Link>
                          {commentDate && (
                            <time
                              dateTime={comment.createdAt}
                              className="text-2xs text-muted-foreground"
                            >
                              · {commentDate}
                            </time>
                          )}
                        </div>

                        {isOwnComment && (
                          <button
                            type="button"
                            aria-label="Eliminar comentario"
                            disabled={deletingCommentId === comment.id}
                            onClick={() => void handleDeleteComment(comment.id)}
                            className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-foreground/95 whitespace-pre-wrap break-words leading-relaxed">
                        {comment.content}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Formulario compacto de nuevo comentario */}
          <form onSubmit={handleCommentSubmit} className="space-y-1.5">
            <label htmlFor={`comment-input-${event.id}`} className="sr-only">
              Escribe un comentario
            </label>
            <textarea
              id={`comment-input-${event.id}`}
              rows={2}
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              onKeyDown={handleCommentKeyDown}
              placeholder="Escribe un comentario..."
              disabled={isSubmittingComment}
              className="w-full resize-none rounded-xl border border-border/70 bg-background px-3 py-2 text-base md:text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  'text-2xs tabular-nums',
                  trimmedLength > COMMENT_MAX_LENGTH
                    ? 'text-destructive font-semibold'
                    : 'text-muted-foreground'
                )}
              >
                {trimmedLength}/{COMMENT_MAX_LENGTH}
              </span>

              <Button
                type="submit"
                size="sm"
                disabled={!commentValidation.valid || isSubmittingComment}
                className="h-8 px-3 text-xs"
              >
                {isSubmittingComment ? 'Publicando...' : 'Publicar'}
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* Modal enriquecido de detalle del ítem */}
      {detailTarget && (
        <SocialItemDetailModal
          open={isDetailOpen}
          onOpenChange={setIsDetailOpen}
          target={detailTarget}
        />
      )}
    </article>
  );
}
