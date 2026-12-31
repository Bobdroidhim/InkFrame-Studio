/**
 * Procedural 16:9 2D Animated Series Background Art
 * Instant non-AI, zero-watermark, exact location backgrounds for all presets.
 */

export const SVG_BACKGROUND_PRESETS: Record<string, string> = {
  'abandoned-classroom': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="acSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3b1d28"/>
      <stop offset="52%" stop-color="#9a3412"/>
      <stop offset="100%" stop-color="#ea580c"/>
    </linearGradient>
    <linearGradient id="acWall" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#acWall)"/>
  <rect x="740" y="60" width="460" height="420" rx="4" fill="url(#acSky)" stroke="#334155" stroke-width="8"/>
  <line x1="970" y1="60" x2="970" y2="480" stroke="#334155" stroke-width="8"/>
  <line x1="740" y1="270" x2="1200" y2="270" stroke="#334155" stroke-width="8"/>
  <polygon points="740,480 800,380 840,410 890,360 930,390 980,340 1020,380 1080,350 1140,400 1200,370 1200,480" fill="#1e1b4b" opacity="0.68"/>
  <rect x="80" y="100" width="560" height="280" rx="4" fill="#14532d" stroke="#78350f" stroke-width="12"/>
  <line x1="120" y1="180" x2="420" y2="180" stroke="#86efac" stroke-width="3" stroke-dasharray="14,10" opacity="0.35"/>
  <line x1="120" y1="220" x2="360" y2="220" stroke="#86efac" stroke-width="3" stroke-dasharray="8,8" opacity="0.3"/>
  <polygon points="0,520 1280,520 1280,720 0,720" fill="#33241b"/>
  <line x1="0" y1="520" x2="1280" y2="520" stroke="#0f172a" stroke-width="6"/>
  <rect x="130" y="545" width="240" height="115" rx="6" fill="#78350f" stroke="#0f172a" stroke-width="6"/>
  <rect x="490" y="560" width="260" height="125" rx="6" fill="#92400e" stroke="#0f172a" stroke-width="6"/>
  <rect x="890" y="545" width="240" height="115" rx="6" fill="#78350f" stroke="#0f172a" stroke-width="6"/>
</svg>`,

  'train-station': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="tsSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#tsSky)"/>
  <polygon points="0,0 1280,0 1280,180 0,140" fill="#0f172a" stroke="#334155" stroke-width="6"/>
  <line x1="260" y1="150" x2="260" y2="480" stroke="#334155" stroke-width="14"/>
  <line x1="660" y1="160" x2="660" y2="480" stroke="#334155" stroke-width="14"/>
  <line x1="1060" y1="175" x2="1060" y2="480" stroke="#334155" stroke-width="14"/>
  <rect x="200" y="146" width="120" height="12" rx="4" fill="#bae6fd"/>
  <rect x="600" y="156" width="120" height="12" rx="4" fill="#bae6fd"/>
  <rect x="1000" y="170" width="120" height="12" rx="4" fill="#bae6fd"/>
  <polygon points="0,480 1280,480 1280,720 0,720" fill="#181c26"/>
  <rect x="0" y="472" width="1280" height="16" fill="#eab308" stroke="#0f172a" stroke-width="3"/>
  <line x1="0" y1="585" x2="1280" y2="585" stroke="#94a3b8" stroke-width="8"/>
  <line x1="0" y1="645" x2="1280" y2="645" stroke="#94a3b8" stroke-width="8"/>
  <ellipse cx="640" cy="540" rx="380" ry="22" fill="#38bdf8" opacity="0.16"/>
  <ellipse cx="320" cy="552" rx="180" ry="18" fill="#f43f5e" opacity="0.16"/>
</svg>`,

  'cliff-overlook': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="coSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e1b4b"/>
      <stop offset="48%" stop-color="#be123c"/>
      <stop offset="85%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#fef08a"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#coSky)"/>
  <circle cx="880" cy="310" r="95" fill="#fef3c7" opacity="0.88"/>
  <polygon points="0,460 180,350 380,430 620,330 850,420 1080,340 1280,410 1280,720 0,720" fill="#312e81" opacity="0.55"/>
  <polygon points="0,520 260,410 520,490 790,395 1060,480 1280,430 1280,720 0,720" fill="#1e1b4b" opacity="0.78"/>
  <polygon points="0,590 420,565 620,605 900,580 1280,620 1280,720 0,720" fill="#0f172a" stroke="#020617" stroke-width="6"/>
</svg>`,

  'celestial-realm': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="crSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="45%" stop-color="#1e3a8a"/>
      <stop offset="100%" stop-color="#ca8a04"/>
    </linearGradient>
    <radialGradient id="crHalo" cx="50%" cy="42%" r="42%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.75"/>
      <stop offset="60%" stop-color="#f59e0b" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#crSky)"/>
  <circle cx="640" cy="300" r="320" fill="url(#crHalo)"/>
  <circle cx="640" cy="300" r="190" fill="none" stroke="#fde047" stroke-width="5" opacity="0.55"/>
  <circle cx="640" cy="300" r="245" fill="none" stroke="#fef08a" stroke-width="2" stroke-dasharray="16,14" opacity="0.45"/>
  <path d="M0 590 Q180 510 380 565 Q620 490 880 570 Q1100 500 1280 565 L1280 720 L0 720 Z" fill="#1e293b" opacity="0.88"/>
  <path d="M0 640 Q260 575 560 620 Q880 560 1280 630 L1280 720 L0 720 Z" fill="#0f172a"/>
</svg>`,

  'cosmic-void': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <radialGradient id="cvBg" cx="50%" cy="45%" r="65%">
      <stop offset="0%" stop-color="#312e81"/>
      <stop offset="52%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#05070e"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#cvBg)"/>
  <ellipse cx="640" cy="360" rx="460" ry="110" transform="rotate(-14 640 360)" fill="none" stroke="#818cf8" stroke-width="4" opacity="0.4"/>
  <ellipse cx="640" cy="360" rx="340" ry="70" transform="rotate(11 640 360)" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.35"/>
  <circle cx="210" cy="140" r="3" fill="#e0e7ff"/><circle cx="380" cy="210" r="2" fill="#e0e7ff"/>
  <circle cx="960" cy="160" r="3" fill="#bae6fd"/><circle cx="1120" cy="270" r="2" fill="#fde68a"/>
  <circle cx="180" cy="520" r="2.5" fill="#c7d2fe"/><circle cx="880" cy="540" r="3" fill="#e0e7ff"/>
  <circle cx="520" cy="110" r="2" fill="#ffffff"/><circle cx="740" cy="610" r="2.5" fill="#bae6fd"/>
  <circle cx="1040" cy="490" r="2" fill="#ffffff"/><circle cx="300" cy="380" r="2" fill="#a5b4fc"/>
</svg>`,

  'cyber-alley': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="caSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#090717"/>
      <stop offset="100%" stop-color="#1f1635"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#caSky)"/>
  <polygon points="0,0 380,80 380,580 0,720" fill="#111827" stroke="#090b10" stroke-width="6"/>
  <polygon points="1280,0 900,80 900,580 1280,720" fill="#111827" stroke="#090b10" stroke-width="6"/>
  <rect x="65" y="130" width="70" height="230" rx="8" fill="#ec4899" opacity="0.72"/>
  <rect x="195" y="190" width="52" height="170" rx="6" fill="#06b6d4" opacity="0.7"/>
  <rect x="1030" y="150" width="66" height="220" rx="8" fill="#06b6d4" opacity="0.68"/>
  <rect x="1140" y="210" width="55" height="160" rx="6" fill="#f43f5e" opacity="0.7"/>
  <polygon points="380,540 900,540 1280,720 0,720" fill="#0f121b"/>
  <ellipse cx="480" cy="630" rx="190" ry="20" fill="#ec4899" opacity="0.24"/>
  <ellipse cx="820" cy="620" rx="200" ry="20" fill="#06b6d4" opacity="0.24"/>
</svg>`,

  'shattered-arena': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="saSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1a0d12"/>
      <stop offset="55%" stop-color="#7f1d1d"/>
      <stop offset="100%" stop-color="#ea580c"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#saSky)"/>
  <polygon points="0,470 150,320 260,440 420,390 540,460 720,400 940,455 1100,310 1280,460 1280,720 0,720" fill="#1c1917" stroke="#0c0a09" stroke-width="6"/>
  <polygon points="220,560 440,520 640,545 860,515 1060,560 1280,720 0,720" fill="#292524" stroke="#0c0a09" stroke-width="6"/>
  <polyline points="420,680 510,600 590,610 670,540" fill="none" stroke="#f97316" stroke-width="6" opacity="0.85"/>
  <polyline points="860,690 780,615 720,625 650,565" fill="none" stroke="#fbbf24" stroke-width="5" opacity="0.8"/>
  <polygon points="240,260 285,220 310,275 260,295" fill="#1c1917" stroke="#0c0a09" stroke-width="5"/>
  <polygon points="990,235 1040,210 1055,265 1005,270" fill="#1c1917" stroke="#0c0a09" stroke-width="5"/>
</svg>`,

  'orbital-station': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <radialGradient id="osEarth" cx="50%" cy="135%" r="85%">
      <stop offset="0%" stop-color="#bae6fd"/>
      <stop offset="40%" stop-color="#2563eb"/>
      <stop offset="72%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#020617"/>
    </radialGradient>
  </defs>
  <rect width="1280" height="720" fill="#030712"/>
  <circle cx="640" cy="1080" r="760" fill="url(#osEarth)" stroke="#38bdf8" stroke-width="8" opacity="0.9"/>
  <rect x="0" y="0" width="1280" height="720" fill="none" stroke="#1e293b" stroke-width="32"/>
  <line x1="340" y1="0" x2="290" y2="720" stroke="#1e293b" stroke-width="24"/>
  <line x1="940" y1="0" x2="990" y2="720" stroke="#1e293b" stroke-width="24"/>
  <polygon points="0,585 1280,585 1280,720 0,720" fill="#0f172a" stroke="#334155" stroke-width="6"/>
  <circle cx="200" cy="120" r="2.5" fill="#fff"/><circle cx="540" cy="90" r="2" fill="#e0f2fe"/>
  <circle cx="820" cy="140" r="2.5" fill="#fff"/><circle cx="1100" cy="110" r="2" fill="#bae6fd"/>
</svg>`,

  'ancient-shrine': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="asSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#042f2e"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#asSky)"/>
  <circle cx="640" cy="180" r="78" fill="#fef9c3" opacity="0.82"/>
  <rect x="110" y="0" width="26" height="720" fill="#064e3b" opacity="0.72"/>
  <rect x="210" y="0" width="18" height="720" fill="#065f46" opacity="0.6"/>
  <rect x="1030" y="0" width="22" height="720" fill="#065f46" opacity="0.6"/>
  <rect x="1135" y="0" width="30" height="720" fill="#064e3b" opacity="0.72"/>
  <rect x="380" y="210" width="520" height="32" rx="6" fill="#b91c1c" stroke="#090b10" stroke-width="6"/>
  <rect x="425" y="275" width="430" height="22" fill="#991b1b" stroke="#090b10" stroke-width="5"/>
  <rect x="455" y="235" width="38" height="320" fill="#991b1b" stroke="#090b10" stroke-width="6"/>
  <rect x="787" y="235" width="38" height="320" fill="#991b1b" stroke="#090b10" stroke-width="6"/>
  <polygon points="0,545 1280,545 1280,720 0,720" fill="#1e293b" stroke="#090b10" stroke-width="6"/>
  <polygon points="460,545 820,545 920,720 360,720" fill="#334155"/>
</svg>`,

  'penthouse-glass': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="pgSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0a0e1a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#pgSky)"/>
  <rect x="90" y="290" width="120" height="260" fill="#0f172a"/><rect x="240" y="210" width="140" height="340" fill="#111827"/>
  <rect x="420" y="260" width="110" height="290" fill="#0f172a"/><rect x="570" y="180" width="150" height="370" fill="#111827"/>
  <rect x="760" y="240" width="120" height="310" fill="#0f172a"/><rect x="920" y="200" width="145" height="350" fill="#111827"/>
  <rect x="1100" y="280" width="120" height="270" fill="#0f172a"/>
  <rect x="280" y="250" width="18" height="12" fill="#fde68a" opacity="0.6"/><rect x="615" y="220" width="22" height="12" fill="#bae6fd" opacity="0.55"/>
  <rect x="965" y="265" width="20" height="12" fill="#fde68a" opacity="0.55"/><rect x="455" y="310" width="16" height="12" fill="#93c5fd" opacity="0.5"/>
  <line x1="320" y1="0" x2="320" y2="540" stroke="#334155" stroke-width="10"/>
  <line x1="640" y1="0" x2="640" y2="540" stroke="#334155" stroke-width="10"/>
  <line x1="960" y1="0" x2="960" y2="540" stroke="#334155" stroke-width="10"/>
  <polygon points="0,535 1280,535 1280,720 0,720" fill="#181c25" stroke="#090b10" stroke-width="6"/>
</svg>`,

  'hospital-corridor': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#0f1e24"/>
  <polygon points="0,0 1280,0 820,210 460,210" fill="#162b33" stroke="#090b10" stroke-width="5"/>
  <polygon points="0,720 1280,720 820,490 460,490" fill="#1b3038" stroke="#090b10" stroke-width="5"/>
  <polygon points="0,0 460,210 460,490 0,720" fill="#13252c" stroke="#090b10" stroke-width="5"/>
  <polygon points="1280,0 820,210 820,490 1280,720" fill="#13252c" stroke="#090b10" stroke-width="5"/>
  <rect x="460" y="210" width="360" height="280" fill="#0b1519" stroke="#334155" stroke-width="6"/>
  <rect x="550" y="90" width="180" height="16" rx="4" fill="#cffafe" opacity="0.88"/>
  <rect x="580" y="160" width="120" height="10" rx="3" fill="#67e8f9" opacity="0.48"/>
  <ellipse cx="640" cy="540" rx="220" ry="26" fill="#67e8f9" opacity="0.16"/>
</svg>`,

  'throne-cathedral': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="tcBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e1135"/>
      <stop offset="100%" stop-color="#090710"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#tcBg)"/>
  <circle cx="640" cy="230" r="135" fill="#4c1d95" stroke="#a78bfa" stroke-width="8" opacity="0.72"/>
  <polygon points="560,230 720,230 980,720 300,720" fill="#fbbf24" opacity="0.09"/>
  <rect x="170" y="0" width="76" height="580" fill="#0f0b18" stroke="#2e1065" stroke-width="6"/>
  <rect x="1034" y="0" width="76" height="580" fill="#0f0b18" stroke="#2e1065" stroke-width="6"/>
  <polygon points="0,560 1280,560 1280,720 0,720" fill="#140f20" stroke="#090b10" stroke-width="6"/>
  <polygon points="520,560 760,560 860,720 420,720" fill="#2e1065" opacity="0.45"/>
</svg>`,

  'holo-command': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#060c18"/>
  <rect x="110" y="130" width="290" height="190" rx="8" fill="#0c4a6e" fill-opacity="0.45" stroke="#38bdf8" stroke-width="4"/>
  <rect x="440" y="95" width="400" height="240" rx="10" fill="#082f49" fill-opacity="0.52" stroke="#0ea5e9" stroke-width="5"/>
  <rect x="880" y="130" width="290" height="190" rx="8" fill="#0c4a6e" fill-opacity="0.45" stroke="#f59e0b" stroke-width="4"/>
  <polyline points="480,260 545,210 615,240 695,160 790,195" fill="none" stroke="#38bdf8" stroke-width="5"/>
  <polygon points="0,500 1280,500 1280,720 0,720" fill="#0b1220" stroke="#1e293b" stroke-width="6"/>
  <polygon points="460,500 820,500 890,720 390,720" fill="#0f172a" stroke="#0ea5e9" stroke-width="6"/>
</svg>`,

  'bridge-highway': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="bhFog" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="58%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#334155"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bhFog)"/>
  <polygon points="340,60 390,60 410,560 320,560" fill="#0f172a" stroke="#334155" stroke-width="6"/>
  <polygon points="890,60 940,60 960,560 870,560" fill="#0f172a" stroke="#334155" stroke-width="6"/>
  <path d="M0 120 Q365 340 640 340 Q915 340 1280 120" fill="none" stroke="#64748b" stroke-width="8"/>
  <polygon points="0,540 1280,540 1280,720 0,720" fill="#0c1017"/>
  <line x1="0" y1="640" x2="1280" y2="640" stroke="#f59e0b" stroke-width="6" stroke-dasharray="32,24"/>
  <ellipse cx="640" cy="620" rx="340" ry="24" fill="#fbbf24" opacity="0.2"/>
</svg>`,
};

export function getSvgBackgroundDataUrl(presetId: string): string | null {
  const svg = SVG_BACKGROUND_PRESETS[presetId];
  if (!svg) return null;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
