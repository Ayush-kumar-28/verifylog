import { useEffect, useState } from 'react';
import { getDefaultCoverUrl } from '../lib/avatar';

interface FreelancerCoverProps {
  name: string;
  backgroundImageUrl?: string | null;
  fallbackSeed?: string;
  className?: string;
}

export function FreelancerCover({
  name,
  backgroundImageUrl,
  fallbackSeed,
  className = 'h-24 w-full',
}: FreelancerCoverProps) {
  const defaultUrl = getDefaultCoverUrl(fallbackSeed || name);
  const [src, setSrc] = useState<string>(backgroundImageUrl || defaultUrl);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setSrc(backgroundImageUrl || defaultUrl);
    setFailedAll(false);
  }, [backgroundImageUrl, defaultUrl]);

  if (failedAll) {
    return (
      <div
        className={`${className} bg-gradient-to-r from-[#2D325A] via-[#4C42B5] to-[#0891B2]`}
      />
    );
  }

  return (
    <img
      src={src}
      alt={`${name} profile background`}
      onError={() => {
        if (src !== defaultUrl) {
          setSrc(defaultUrl);
        } else {
          setFailedAll(true);
        }
      }}
      className={`${className} object-cover block`}
    />
  );
}
