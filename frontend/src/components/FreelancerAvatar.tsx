import { useEffect, useState } from 'react';
import { formatInitials, getDefaultAvatarUrl } from '../lib/avatar';

interface FreelancerAvatarProps {
  name: string;
  avatarUrl?: string | null;
  fallbackSeed?: string;
  sizeClassName?: string;
}

export function FreelancerAvatar({
  name,
  avatarUrl,
  fallbackSeed,
  sizeClassName = 'h-10 w-10',
}: FreelancerAvatarProps) {
  const defaultUrl = getDefaultAvatarUrl(fallbackSeed || name);
  const [src, setSrc] = useState<string>(avatarUrl || defaultUrl);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setSrc(avatarUrl || defaultUrl);
    setFailedAll(false);
  }, [avatarUrl, defaultUrl]);

  if (failedAll) {
    return (
      <div
        className={`${sizeClassName} rounded-full bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center text-xs font-bold text-white shrink-0`}
      >
        {formatInitials(name)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${name} profile picture`}
      onError={() => {
        if (src !== defaultUrl) {
          setSrc(defaultUrl);
        } else {
          setFailedAll(true);
        }
      }}
      className={`${sizeClassName} rounded-full object-cover border border-[#3E4366] bg-[#1B1E30] shrink-0`}
    />
  );
}
