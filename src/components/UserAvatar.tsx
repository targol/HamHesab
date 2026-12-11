import React from 'react';

export interface AnimatedAvatarOption {
  id: string;
  value: string;
  label: string;
  bgGradient: string;
}

export const ANIMATED_AVATARS: AnimatedAvatarOption[] = [
  {
    id: 'fox',
    value: 'avatar:fox',
    label: 'روباه',
    bgGradient: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
  },
  {
    id: 'cat',
    value: 'avatar:cat',
    label: 'گربه',
    bgGradient: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)',
  },
  {
    id: 'panda',
    value: 'avatar:panda',
    label: 'پاندا',
    bgGradient: 'linear-gradient(135deg, #14b8a6 0%, #0f766e 100%)',
  },
  {
    id: 'robot',
    value: 'avatar:robot',
    label: 'ربات',
    bgGradient: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
  },
  {
    id: 'astronaut',
    value: 'avatar:astronaut',
    label: 'فضانورد',
    bgGradient: 'linear-gradient(135deg, #1e1b4b 0%, #4338ca 100%)',
  },
  {
    id: 'traveler',
    value: 'avatar:traveler',
    label: 'مسافر',
    bgGradient: 'linear-gradient(135deg, #0ea5e9 0%, #0369a1 100%)',
  },
  {
    id: 'coffee',
    value: 'avatar:coffee',
    label: 'کافه',
    bgGradient: 'linear-gradient(135deg, #d97706 0%, #92400e 100%)',
  },
  {
    id: 'crown',
    value: 'avatar:crown',
    label: 'تاج طلایی',
    bgGradient: 'linear-gradient(135deg, #facc15 0%, #ca8a04 100%)',
  },
];

export function isAnimatedAvatarValue(value?: string): boolean {
  return Boolean(value && value.startsWith('avatar:'));
}

export function getAnimatedAvatarOption(
  value?: string
): AnimatedAvatarOption | undefined {
  if (!value || !value.startsWith('avatar:')) return undefined;
  return ANIMATED_AVATARS.find((item) => item.value === value);
}

interface UserAvatarProps {
  name?: string;
  avatarValue?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-5 h-5 text-[10px]',
  sm: 'w-7 h-7 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-12 h-12 text-lg',
};

function renderAvatarArtwork(avatarId: string): React.ReactNode {
  switch (avatarId) {
    case 'fox':
      return (
        <svg viewBox="0 0 40 40" className="w-[82%] h-[82%]" aria-hidden="true">
          <g className="avatar-anim-float">
            <polygon points="8,18 11,6 18,13" fill="#fff7ed" />
            <polygon points="32,18 29,6 22,13" fill="#fff7ed" />
            <polygon points="10,16 12,9 16,13" fill="#fdba74" />
            <polygon points="30,16 28,9 24,13" fill="#fdba74" />
            <path
              d="M8 18 C8 11, 32 11, 32 18 C32 27, 24 32, 20 33 C16 32, 8 27, 8 18 Z"
              fill="#fff7ed"
            />
            <path
              d="M9 18 C11 23, 15 26, 20 33 C14 31, 9 26, 9 18 Z"
              fill="#ffedd5"
            />
            <g className="avatar-anim-blink">
              <circle cx="15" cy="20.5" r="2.1" fill="#1e293b" />
              <circle cx="25" cy="20.5" r="2.1" fill="#1e293b" />
              <circle cx="15.7" cy="19.8" r="0.65" fill="#ffffff" />
              <circle cx="25.7" cy="19.8" r="0.65" fill="#ffffff" />
            </g>
            <ellipse cx="20" cy="26.5" rx="2.3" ry="1.6" fill="#1e293b" />
          </g>
        </svg>
      );

    case 'cat':
      return (
        <svg viewBox="0 0 40 40" className="w-[82%] h-[82%]" aria-hidden="true">
          <g className="avatar-anim-tilt">
            <polygon points="9,18 10,7 18,13" fill="#f5f3ff" />
            <polygon points="31,18 30,7 22,13" fill="#f5f3ff" />
            <polygon points="11,16 11.5,10 16,13.5" fill="#f472b6" />
            <polygon points="29,16 28.5,10 24,13.5" fill="#f472b6" />
            <circle cx="20" cy="22" r="11" fill="#f5f3ff" />
            <g className="avatar-anim-blink">
              <circle cx="15.5" cy="21" r="2" fill="#1e1b4b" />
              <circle cx="24.5" cy="21" r="2" fill="#1e1b4b" />
              <circle cx="16.1" cy="20.4" r="0.6" fill="#ffffff" />
              <circle cx="25.1" cy="20.4" r="0.6" fill="#ffffff" />
            </g>
            <polygon points="18.5,24.5 21.5,24.5 20,26.3" fill="#f472b6" />
            <path
              d="M17.5 27.2 Q20 29 22.5 27.2"
              fill="none"
              stroke="#4c1d95"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case 'panda':
      return (
        <svg viewBox="0 0 40 40" className="w-[84%] h-[84%]" aria-hidden="true">
          <g className="avatar-anim-tilt">
            <circle cx="11.5" cy="12" r="4.3" fill="#0f172a" />
            <circle cx="28.5" cy="12" r="4.3" fill="#0f172a" />
            <circle cx="20" cy="22" r="11.2" fill="#ffffff" />
            <ellipse
              cx="15"
              cy="21"
              rx="3.3"
              ry="4"
              transform="rotate(-15 15 21)"
              fill="#0f172a"
            />
            <ellipse
              cx="25"
              cy="21"
              rx="3.3"
              ry="4"
              transform="rotate(15 25 21)"
              fill="#0f172a"
            />
            <g className="avatar-anim-blink">
              <circle cx="15.3" cy="20.6" r="1.2" fill="#ffffff" />
              <circle cx="24.7" cy="20.6" r="1.2" fill="#ffffff" />
            </g>
            <ellipse cx="20" cy="25.2" rx="2.1" ry="1.4" fill="#0f172a" />
            <circle cx="12.2" cy="25.8" r="1.5" fill="#fda4af" opacity="0.7" />
            <circle cx="27.8" cy="25.8" r="1.5" fill="#fda4af" opacity="0.7" />
          </g>
        </svg>
      );

    case 'robot':
      return (
        <svg viewBox="0 0 40 40" className="w-[82%] h-[82%]" aria-hidden="true">
          <g className="avatar-anim-float">
            <line
              x1="20"
              y1="6"
              x2="20"
              y2="12"
              stroke="#e0f2fe"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle
              cx="20"
              cy="5.5"
              r="2.4"
              fill="#fde047"
              className="avatar-anim-twinkle"
            />
            <rect
              x="9"
              y="12"
              width="22"
              height="19"
              rx="6"
              fill="#eff6ff"
            />
            <rect
              x="12"
              y="16"
              width="16"
              height="8"
              rx="3.5"
              fill="#0f172a"
            />
            <g className="avatar-anim-blink">
              <circle cx="16.5" cy="20" r="2.1" fill="#38bdf8" />
              <circle cx="23.5" cy="20" r="2.1" fill="#38bdf8" />
            </g>
            <rect
              x="16"
              y="26.5"
              width="8"
              height="2"
              rx="1"
              fill="#2563eb"
            />
          </g>
        </svg>
      );

    case 'astronaut':
      return (
        <svg viewBox="0 0 40 40" className="w-[84%] h-[84%]" aria-hidden="true">
          <circle
            cx="7.5"
            cy="9"
            r="1.4"
            fill="#fde047"
            className="avatar-anim-twinkle"
          />
          <circle
            cx="33"
            cy="11"
            r="1.1"
            fill="#93c5fd"
            className="avatar-anim-twinkle"
          />
          <g className="avatar-anim-float">
            <circle cx="20" cy="21" r="11.5" fill="#f8fafc" />
            <rect
              x="12"
              y="15"
              width="16"
              height="11"
              rx="5.5"
              fill="#0f172a"
            />
            <path
              d="M15 18.2 C16.5 16.8, 19 16.8, 20.5 17.5"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="24" cy="22.5" r="1.2" fill="#6366f1" />
          </g>
        </svg>
      );

    case 'traveler':
      return (
        <svg viewBox="0 0 40 40" className="w-[82%] h-[82%]" aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r="13"
            fill="#f0f9ff"
            stroke="#bae6fd"
            strokeWidth="2"
          />
          <circle cx="20" cy="9.5" r="1.2" fill="#0369a1" />
          <circle cx="20" cy="30.5" r="1.2" fill="#94a3b8" />
          <circle cx="9.5" cy="20" r="1.2" fill="#94a3b8" />
          <circle cx="30.5" cy="20" r="1.2" fill="#94a3b8" />
          <g className="avatar-anim-compass">
            <polygon points="20,10.5 23.2,20 20,18.2 16.8,20" fill="#ef4444" />
            <polygon points="20,29.5 23.2,20 20,21.8 16.8,20" fill="#0f172a" />
            <circle cx="20" cy="20" r="2" fill="#f8fafc" stroke="#0f172a" strokeWidth="1" />
          </g>
        </svg>
      );

    case 'coffee':
      return (
        <svg viewBox="0 0 40 40" className="w-[82%] h-[82%]" aria-hidden="true">
          <g className="avatar-anim-steam">
            <path
              d="M15 14 Q14 11, 16 9"
              fill="none"
              stroke="#fef3c7"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M20 13 Q19 10, 21 8"
              fill="none"
              stroke="#fef3c7"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M25 14 Q24 11, 26 9"
              fill="none"
              stroke="#fef3c7"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </g>
          <path
            d="M10 17 H27 V24 C27 28.5, 23.5 31, 18.5 31 C13.5 31, 10 28.5, 10 24 Z"
            fill="#fffbeb"
          />
          <path
            d="M27 19 H29.5 C31.5 19, 32.5 20.3, 32.5 22 C32.5 23.7, 31.5 25, 29.5 25 H27"
            fill="none"
            stroke="#fffbeb"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <rect x="9" y="32" width="19" height="2.2" rx="1.1" fill="#fde68a" />
        </svg>
      );

    case 'crown':
      return (
        <svg viewBox="0 0 40 40" className="w-[82%] h-[82%]" aria-hidden="true">
          <circle
            cx="20"
            cy="8"
            r="1.6"
            fill="#ffffff"
            className="avatar-anim-twinkle"
          />
          <g className="avatar-anim-float">
            <path
              d="M8 28 L10 14 L16.5 20 L20 12 L23.5 20 L30 14 L32 28 Z"
              fill="#ffffff"
              stroke="#fef9c3"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <rect
              x="9"
              y="28.5"
              width="22"
              height="3.2"
              rx="1.6"
              fill="#fef08a"
            />
            <circle cx="20" cy="23.5" r="1.8" fill="#ea580c" />
            <circle cx="14" cy="24.5" r="1.3" fill="#0ea5e9" />
            <circle cx="26" cy="24.5" r="1.3" fill="#0ea5e9" />
          </g>
        </svg>
      );

    default:
      return null;
  }
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarValue,
  size = 'md',
  className = '',
}) => {
  const animatedOption = getAnimatedAvatarOption(avatarValue);
  const sizeCls = SIZE_CLASSES[size];

  if (animatedOption) {
    return (
      <span
        className={`${sizeCls} rounded-full inline-flex items-center justify-center shrink-0 overflow-hidden select-none ${className}`}
        style={{ background: animatedOption.bgGradient }}
        aria-hidden="true"
      >
        {renderAvatarArtwork(animatedOption.id)}
      </span>
    );
  }

  const fallbackInitial = (name?.trim() || 'ک')[0];
  const bgHex =
    avatarValue && !avatarValue.startsWith('avatar:') ? avatarValue : '#0d9488';

  return (
    <span
      className={`${sizeCls} rounded-full inline-flex items-center justify-center text-white font-extrabold shrink-0 select-none ${className}`}
      style={{ backgroundColor: bgHex }}
      aria-hidden="true"
    >
      {fallbackInitial}
    </span>
  );
};
