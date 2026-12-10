function hashSeed(input) {
  let hash = 2166136261;
  const text = String(input || 'verifylog');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const BACKGROUNDS = [
  ['#4F46E5', '#06B6D4'],
  ['#7367F0', '#9E95F5'],
  ['#0EA5E9', '#2563EB'],
  ['#10B981', '#0D9488'],
  ['#EC4899', '#8B5CF6'],
  ['#F59E0B', '#EF4444'],
  ['#6366F1', '#3B82F6'],
  ['#14B8A6', '#22C55E'],
];

const SKIN_TONES = [
  { base: '#F9D5B8', shadow: '#E2B492' },
  { base: '#F1C29B', shadow: '#D59D73' },
  { base: '#DFAA7D', shadow: '#BF8456' },
  { base: '#C68B59', shadow: '#A56A3C' },
  { base: '#9B643D', shadow: '#7D4B28' },
  { base: '#70442A', shadow: '#54301B' },
];

const HAIR_COLORS = ['#1E1B18', '#2C221E', '#4A3123', '#6D472F', '#293241', '#8D5524'];
const SHIRT_COLORS = ['#1E293B', '#312E81', '#0F766E', '#374151', '#4338CA', '#1D4ED8', '#065F46', '#7C2D12'];

function renderHairBack(styleIndex, hairColor, isFeminine) {
  if (!isFeminine) {
    return '';
  }
  if (styleIndex % 3 === 0) {
    // Long flowing hair
    return `<path d="M24 58 C24 30, 96 30, 96 58 L98 95 C88 102, 32 102, 22 95 Z" fill="${hairColor}"/>`;
  }
  if (styleIndex % 3 === 1) {
    // Medium shoulder bob
    return `<path d="M26 56 C26 30, 94 30, 94 56 L95 82 C85 88, 35 88, 25 82 Z" fill="${hairColor}"/>`;
  }
  // Top bun + back frame
  return `
    <circle cx="60" cy="21" r="13" fill="${hairColor}"/>
    <path d="M28 54 C28 32, 92 32, 92 54 L90 74 L30 74 Z" fill="${hairColor}"/>
  `;
}

function renderHairFront(styleIndex, hairColor, isFeminine) {
  if (isFeminine) {
    if (styleIndex % 2 === 0) {
      return `<path d="M31 51 C32 32, 88 32, 89 51 C82 40, 68 38, 60 44 C50 38, 38 41, 31 51 Z" fill="${hairColor}"/>`;
    }
    return `<path d="M31 52 C32 31, 88 31, 89 52 C79 39, 44 37, 31 52 Z" fill="${hairColor}"/>`;
  }
  const variant = styleIndex % 3;
  if (variant === 0) {
    // Side-parted modern crop
    return `<path d="M31 52 C30 29, 90 27, 89 52 C84 41, 70 37, 48 40 C39 41, 34 45, 31 52 Z" fill="${hairColor}"/>`;
  }
  if (variant === 1) {
    // Curly / textured top
    return `<path d="M31 51 C28 36, 39 27, 50 29 C57 23, 69 24, 75 29 C86 28, 92 38, 89 51 C82 41, 69 39, 60 40 C49 39, 38 42, 31 51 Z" fill="${hairColor}"/>`;
  }
  // Neat short fade
  return `<path d="M32 50 C33 31, 87 31, 88 50 C81 40, 67 38, 60 38 C53 38, 39 40, 32 50 Z" fill="${hairColor}"/>`;
}

export function renderAvatarSvg(seed, options = {}) {
  const hash = hashSeed(seed);
  const bg = BACKGROUNDS[hash % BACKGROUNDS.length];
  const skin = SKIN_TONES[(hash >>> 3) % SKIN_TONES.length];
  const hairColor = HAIR_COLORS[(hash >>> 6) % HAIR_COLORS.length];
  const shirtColor = SHIRT_COLORS[(hash >>> 9) % SHIRT_COLORS.length];
  const styleIndex = (hash >>> 12) % 6;

  const rawStyle = String(options.style || '').toLowerCase();
  const isFeminine = rawStyle === 'f' ? true : rawStyle === 'm' ? false : ((hash >>> 15) % 2 === 1);
  const hasGlasses = ((hash >>> 16) % 4) === 0;
  const hasBeard = !isFeminine && ((hash >>> 18) % 3) === 0;

  const hairBack = renderHairBack(styleIndex, hairColor, isFeminine);
  const hairFront = renderHairFront(styleIndex, hairColor, isFeminine);

  const glassesSvg = hasGlasses
    ? `<g stroke="#1E293B" stroke-width="2" fill="rgba(255,255,255,0.12)">
         <rect x="41" y="54" width="15" height="10" rx="3"/>
         <rect x="64" y="54" width="15" height="10" rx="3"/>
         <line x1="56" y1="59" x2="64" y2="59"/>
       </g>`
    : '';

  const beardSvg = hasBeard
    ? `<path d="M38 64 C39 78, 48 84, 60 84 C72 84, 81 78, 82 64 C78 72, 71 76, 60 76 C49 76, 42 72, 38 64 Z" fill="${hairColor}" opacity="0.82"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Freelancer avatar">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg[0]}"/>
      <stop offset="100%" stop-color="${bg[1]}"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="60" fill="url(#bg)"/>
  <circle cx="96" cy="26" r="18" fill="#FFFFFF" opacity="0.08"/>
  <circle cx="22" cy="96" r="22" fill="#FFFFFF" opacity="0.06"/>
  ${hairBack}
  <!-- Shoulders & Shirt -->
  <path d="M22 120 C24 96, 40 88, 60 88 C80 88, 96 96, 98 120 Z" fill="${shirtColor}"/>
  <path d="M49 89 L60 99 L71 89" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-opacity="0.25"/>
  <!-- Neck -->
  <rect x="51" y="75" width="18" height="18" rx="8" fill="${skin.shadow}"/>
  <!-- Ears -->
  <circle cx="34" cy="60" r="5" fill="${skin.shadow}"/>
  <circle cx="86" cy="60" r="5" fill="${skin.shadow}"/>
  <!-- Head -->
  <rect x="34" y="34" width="52" height="50" rx="25" fill="${skin.base}"/>
  ${hairFront}
  <!-- Eyes & Brows -->
  <path d="M43 52 Q48 49 53 52" fill="none" stroke="${hairColor}" stroke-width="2" stroke-linecap="round"/>
  <path d="M67 52 Q72 49 77 52" fill="none" stroke="${hairColor}" stroke-width="2" stroke-linecap="round"/>
  <circle cx="48" cy="59" r="2.7" fill="#1E293B"/>
  <circle cx="72" cy="59" r="2.7" fill="#1E293B"/>
  <circle cx="49" cy="58" r="0.8" fill="#FFFFFF"/>
  <circle cx="73" cy="58" r="0.8" fill="#FFFFFF"/>
  <!-- Nose & Smile -->
  <path d="M60 58 L58.5 65 L61.5 66" fill="none" stroke="${skin.shadow}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  ${beardSvg}
  <path d="M52 71 Q60 77 68 71" fill="none" stroke="${hasBeard ? '#F8FAFC' : '#7C3E2D'}" stroke-width="2.2" stroke-linecap="round"/>
  ${glassesSvg}
</svg>`;
}

export function buildDefaultFreelancerAvatarUrl(seed, style) {
  const safeSeed = encodeURIComponent(String(seed || 'verifylog'));
  if (style === 'f' || style === 'm') {
    return `/api/profiles/avatar/${safeSeed}?style=${style}`;
  }
  return `/api/profiles/avatar/${safeSeed}`;
}

const COVER_PALETTES = [
  ['#1E1B4B', '#4338CA', '#06B6D4'],
  ['#172554', '#2563EB', '#38BDF8'],
  ['#064E3B', '#059669', '#2DD4BF'],
  ['#3B0764', '#7C3AED', '#EC4899'],
  ['#1F2937', '#4F46E5', '#22D3EE'],
  ['#31102F', '#9D174D', '#F59E0B'],
  ['#0F172A', '#0284C7', '#34D399'],
  ['#2E1065', '#6366F1', '#A855F7'],
];

export function renderCoverSvg(seed) {
  const hash = hashSeed(`cover:${seed || 'verifylog'}`);
  const palette = COVER_PALETTES[hash % COVER_PALETTES.length];
  const waveShift = (hash >>> 4) % 80;
  const orbX = 420 + ((hash >>> 8) % 140);
  const orbY = 30 + ((hash >>> 12) % 80);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 180" width="600" height="180" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Freelancer profile banner">
  <defs>
    <linearGradient id="cbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette[0]}"/>
      <stop offset="55%" stop-color="${palette[1]}"/>
      <stop offset="100%" stop-color="${palette[2]}"/>
    </linearGradient>
    <radialGradient id="orb" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="180" fill="url(#cbg)"/>
  <circle cx="${orbX}" cy="${orbY}" r="110" fill="url(#orb)"/>
  <circle cx="${120 + waveShift}" cy="150" r="95" fill="#FFFFFF" opacity="0.06"/>
  <path d="M0 ${125 - (waveShift % 25)} Q150 ${70 + (waveShift % 30)} 320 ${115 - (waveShift % 20)} T600 95 L600 180 L0 180 Z" fill="#0F172A" opacity="0.22"/>
  <path d="M0 148 Q200 ${110 + (waveShift % 25)} 410 140 T600 128 L600 180 L0 180 Z" fill="#FFFFFF" opacity="0.08"/>
  <g stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="1">
    <line x1="0" y1="45" x2="600" y2="45"/>
    <line x1="0" y1="90" x2="600" y2="90"/>
    <line x1="0" y1="135" x2="600" y2="135"/>
    <line x1="150" y1="0" x2="150" y2="180"/>
    <line x1="300" y1="0" x2="300" y2="180"/>
    <line x1="450" y1="0" x2="450" y2="180"/>
  </g>
</svg>`;
}

export function buildDefaultFreelancerCoverUrl(seed) {
  const safeSeed = encodeURIComponent(String(seed || 'verifylog'));
  return `/api/profiles/cover/${safeSeed}`;
}
