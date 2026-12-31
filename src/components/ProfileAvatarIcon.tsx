import { ProfileAvatarId } from '../types/vault';
import { PROFILE_AVATAR_OPTIONS } from '../lib/indexedDb';

interface ProfileAvatarIconProps {
  avatarId: ProfileAvatarId;
  size?: number;
}

export function ProfileAvatarIcon({ avatarId, size = 28 }: ProfileAvatarIconProps) {
  const opt =
    PROFILE_AVATAR_OPTIONS.find((o) => o.id === avatarId) ?? PROFILE_AVATAR_OPTIONS[0];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className="shrink-0 overflow-hidden rounded-full border border-[#3a4152]"
      aria-hidden="true"
    >
      <rect width="40" height="40" fill={opt.bg} />
      {/* Shoulders */}
      <path
        d="M6 42 Q8 27 20 27 Q32 27 34 42 Z"
        fill={opt.accent}
        stroke="#0c0d10"
        strokeWidth="2.5"
      />
      {/* Head */}
      <circle cx="20" cy="17" r="8.5" fill="#f2cbb0" stroke="#0c0d10" strokeWidth="2.5" />
      {/* Hair bangs */}
      <path
        d="M11 16 Q11 7 20 7 Q29 7 29 16 L24 12 L20 15 L15 12 Z"
        fill={opt.hair}
        stroke="#0c0d10"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Eyes */}
      <circle cx="17" cy="17.5" r="1.4" fill="#0c0d10" />
      <circle cx="23" cy="17.5" r="1.4" fill="#0c0d10" />
    </svg>
  );
}
