import { FramedAvatar, type FramedAvatarSize } from './FramedAvatar';

export type UserAvatarSize = Exclude<FramedAvatarSize, 'xs'>;

export interface Props {
  avatarUrl?: string | null;
  displayName: string;
  username?: string;
  size?: UserAvatarSize;
  frameId?: string | null;
  presetAvatarId?: string | null;
  className?: string;
}

/**
 * Alias compatible hacia FramedAvatar para renderización unificada en toda la app.
 */
export function UserAvatar(props: Props) {
  return <FramedAvatar {...props} />;
}
