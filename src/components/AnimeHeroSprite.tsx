import { useId } from 'react';
import { AvatarConfig, ExpressionId, SpriteBackgroundMode } from '../types/studio';

interface AnimeHeroSpriteProps {
  avatarConfig: AvatarConfig;
  godModeAura?: boolean;
  className?: string;
}

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return hex;
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + amount));
  const b = Math.min(255, Math.max(0, (num & 255) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function AnimeHeroSprite({
  avatarConfig,
  godModeAura = false,
  className = '',
}: AnimeHeroSpriteProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const isGod = godModeAura || avatarConfig.expression === 'god-mode';
  const skinBase = avatarConfig.skinColor || '#f2cbb0';
  const skinShadow = shadeHex(skinBase, -28);
  const hairBase = avatarConfig.hairColor || '#1f2430';
  const hairDark = shadeHex(hairBase, -26);
  const hairHighlight = isGod ? '#fde047' : shadeHex(hairBase, 34);
  const outfitBase = avatarConfig.outfitPrimary || '#364152';
  const outfitDark = shadeHex(outfitBase, -28);
  const accentColor = avatarConfig.outfitAccent || '#f59e0b';
  const accessoryColor = avatarConfig.accessoryColor || accentColor;
  const eyeGlow = isGod ? '#facc15' : avatarConfig.eyeColor || '#2563eb';
  const ink = avatarConfig.styleId === 'flash' ? '#0e1116' : '#111319';
  const strokeW = avatarConfig.styleId === 'webcomic' ? 4.8 : avatarConfig.styleId === 'flash' ? 3.4 : 4.4;

  const isAngry = avatarConfig.expression === 'angry' || isGod;
  const isSad = avatarConfig.expression === 'sad';
  const isShocked = avatarConfig.expression === 'shocked';
  const isTalking = avatarConfig.expression === 'talking';
  const isPointing = avatarConfig.expression === 'pointing';
  const isLaughing = avatarConfig.expression === 'laughing';

  const eyeHeight = isShocked ? 18 : isAngry ? 11 : avatarConfig.eyeStyle === 'tired' ? 11 : 14;
  const browYOffset = isAngry ? 4 : isShocked ? -6 : isSad ? -2 : isLaughing ? -4 : 0;

  return (
    <svg
      viewBox="0 0 420 460"
      role="img"
      aria-label={`2D anime character sprite (${avatarConfig.expression})`}
      className={`select-none ${className}`}
      style={{
        transform: avatarConfig.flipHorizontal ? 'scaleX(-1)' : undefined,
        transformOrigin: 'center center',
      }}
    >
      <defs>
        <radialGradient id={`aura-grad-${uid}`} cx="50%" cy="46%" r="50%">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.62" />
          <stop offset="48%" stopColor="#f59e0b" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`cloth-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={outfitBase} />
          <stop offset="100%" stopColor={outfitDark} />
        </linearGradient>
        <filter id={`glow-${uid}`} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* God-Mode Aura Halo & Crackling Lightning Bolts */}
      {isGod && (
        <g aria-hidden="true">
          <ellipse cx="210" cy="235" rx="185" ry="205" fill={`url(#aura-grad-${uid})`} />
          <circle
            cx="210"
            cy="195"
            r="142"
            fill="none"
            stroke="#facc15"
            strokeOpacity="0.48"
            strokeWidth="3"
            strokeDasharray="18 12"
          />
          <circle
            cx="210"
            cy="195"
            r="116"
            fill="none"
            stroke="#fef08a"
            strokeOpacity="0.35"
            strokeWidth="1.8"
          />
          {/* Lightning arcs */}
          <path
            d="M52 250 L82 208 L68 198 L106 146 L94 138 L128 96"
            fill="none"
            stroke="#fef08a"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#glow-${uid})`}
          />
          <path
            d="M366 254 L338 206 L354 196 L316 142 L332 132 L296 86"
            fill="none"
            stroke="#facc15"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#glow-${uid})`}
          />
          <path
            d="M114 384 L132 336 L116 326 L146 284"
            fill="none"
            stroke="#fde047"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M312 378 L288 332 L306 324 L274 280"
            fill="none"
            stroke="#fde047"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Flowing Scarf Tails Behind Torso */}
      {avatarConfig.accessory === 'scarf' && (
        <path
          d="M148 296 C108 320, 74 370, 56 416 L108 424 C122 384, 146 346, 172 318 Z"
          fill={shadeHex(accessoryColor, -18)}
          stroke={ink}
          strokeWidth={strokeW}
          strokeLinejoin="round"
        />
      )}

      {/* High Ponytail / Swept Back Hair Silhouette */}
      {avatarConfig.hairStyle === 'ponytail' && (
        <path
          d="M250 112 C298 98, 330 140, 316 206 C302 184, 286 172, 260 156 Z"
          fill={hairDark}
          stroke={ink}
          strokeWidth={strokeW}
          strokeLinejoin="round"
        />
      )}
      {avatarConfig.hairStyle === 'swept' && (
        <path
          d="M126 146 C96 198, 92 276, 118 332 C136 290, 142 250, 150 212 Z"
          fill={hairDark}
          stroke={ink}
          strokeWidth={strokeW}
          strokeLinejoin="round"
        />
      )}

      {/* Torso & Outfit Base (breathing micro-motion + subtle asymmetric lapel/pocket/pin) */}
      <g className="hero-part-torso" data-part="torso">
        {avatarConfig.outfitStyle === 'coat' ? (
          <>
            <path
              d="M90 460 L116 310 C125 284, 156 276, 210 276 C264 276, 294 286, 304 316 L330 460 Z"
              fill={`url(#cloth-grad-${uid})`}
              stroke={ink}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Asymmetric coat lapels */}
            <path
              d="M162 274 L138 332 L182 358 L192 292 Z"
              fill={outfitBase}
              stroke={ink}
              strokeWidth={strokeW - 0.6}
            />
            <path
              d="M258 274 L276 322 L238 352 L228 292 Z"
              fill={outfitBase}
              stroke={ink}
              strokeWidth={strokeW - 0.6}
            />
            {/* Left-side lapel pin & chest pocket for clear flip orientation */}
            <circle cx="164" cy="316" r="5" fill={accentColor} stroke={ink} strokeWidth="2" />
            <rect x="242" y="346" width="32" height="16" rx="3" fill={outfitDark} stroke={ink} strokeWidth="2" />
            <path d="M188 294 L232 294 L222 460 L198 460 Z" fill="#141821" />
          </>
        ) : avatarConfig.outfitStyle === 'blazer' ? (
          <>
            <path
              d="M96 460 L122 312 C131 286, 162 278, 210 278 C258 278, 288 288, 298 318 L324 460 Z"
              fill={`url(#cloth-grad-${uid})`}
              stroke={ink}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* White shirt + angled tie */}
            <polygon points="184,278 236,278 210,362" fill="#f1f5f9" stroke={ink} strokeWidth="2.4" />
            <polygon points="204,296 216,296 220,364 210,378 200,364" fill={accentColor} stroke={ink} strokeWidth="2.2" />
            <rect x="244" y="336" width="30" height="8" rx="2" fill={accentColor} stroke={ink} strokeWidth="1.8" />
          </>
        ) : avatarConfig.outfitStyle === 'jacket' ? (
          <>
            <path
              d="M92 460 L118 310 C128 282, 160 276, 210 276 C260 276, 290 284, 302 316 L328 460 Z"
              fill={`url(#cloth-grad-${uid})`}
              stroke={ink}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            {/* Asymmetric diagonal zipper + badge patch */}
            <path d="M180 282 L172 460" stroke={accentColor} strokeWidth="5" />
            <path d="M240 282 L248 460" stroke={accentColor} strokeWidth="5" />
            <path d="M204 294 L218 460" stroke="#94a3b8" strokeWidth="2.5" strokeDasharray="6 4" />
            <rect x="246" y="330" width="28" height="18" rx="4" fill={accentColor} stroke={ink} strokeWidth="2" />
            <rect x="195" y="294" width="30" height="166" fill="#161922" />
          </>
        ) : avatarConfig.outfitStyle === 'turtleneck' ? (
          <>
            <path
              d="M98 460 L124 312 C133 286, 162 278, 210 278 C258 278, 286 288, 296 318 L322 460 Z"
              fill="#181b22"
              stroke={ink}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <rect
              x="176"
              y="256"
              width="68"
              height="42"
              rx="10"
              fill="#222630"
              stroke={ink}
              strokeWidth={strokeW - 0.5}
            />
            <circle cx="256" cy="340" r="5" fill={accentColor} stroke={ink} strokeWidth="2" />
          </>
        ) : (
          /* Default: High-Collar Hoodie with asymmetric pocket & diagonal zipper tag */
          <>
            <path
              d="M94 460 L120 312 C131 285, 160 276, 210 276 C260 276, 290 288, 300 318 L326 460 Z"
              fill={`url(#cloth-grad-${uid})`}
              stroke={ink}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <path
              d="M150 286 C164 252, 256 252, 270 286 C252 308, 168 308, 150 286 Z"
              fill={outfitDark}
              stroke={ink}
              strokeWidth={strokeW - 0.5}
            />
            {/* Asymmetric drawstring lengths + chest pocket badge */}
            <line x1="194" y1="306" x2="188" y2="374" stroke={accentColor} strokeWidth="4" strokeLinecap="round" />
            <line x1="226" y1="306" x2="230" y2="352" stroke={accentColor} strokeWidth="4" strokeLinecap="round" />
            <rect x="242" y="344" width="32" height="18" rx="4" fill={outfitDark} stroke={ink} strokeWidth="2.2" />
            <line x1="246" y1="349" x2="262" y2="349" stroke={accentColor} strokeWidth="3" strokeLinecap="round" />
          </>
        )}
      </g>

      {/* Neck & Collarbone Shadow */}
      <path
        d="M188 232 L188 284 C196 296, 224 296, 232 284 L232 232 Z"
        fill={skinBase}
        stroke={ink}
        strokeWidth={strokeW - 0.6}
      />
      <path d="M190 236 C202 256, 218 256, 230 236 Z" fill={skinShadow} opacity="0.65" />

      {/* Scarf Wrap Around Neck */}
      {avatarConfig.accessory === 'scarf' && (
        <path
          d="M156 270 C172 258, 248 258, 264 270 L270 308 C236 322, 184 322, 150 308 Z"
          fill={accessoryColor}
          stroke={ink}
          strokeWidth={strokeW}
          strokeLinejoin="round"
        />
      )}

      {/* Head Layer (independent gentle tilt + asymmetric jawline/ears) */}
      <g className="hero-part-head" data-part="head">
      {/* Ears */}
      <path
        d="M136 176 C122 174, 120 202, 134 210"
        fill={skinBase}
        stroke={ink}
        strokeWidth={strokeW - 0.5}
      />
      <path
        d="M284 176 C298 174, 300 202, 286 210"
        fill={skinBase}
        stroke={ink}
        strokeWidth={strokeW - 0.5}
      />

      {/* Head / Anime Chin Jawline */}
      <path
        d="M136 146 C136 96, 284 96, 284 146 L282 198 C280 226, 238 256, 210 258 C182 256, 140 226, 138 198 Z"
        fill={skinBase}
        stroke={ink}
        strokeWidth={strokeW}
        strokeLinejoin="round"
      />

      {/* Cheek Bandage Accessory */}
      {avatarConfig.accessory === 'bandage' && (
        <g transform="rotate(-14 252 210)">
          <rect
            x="236"
            y="202"
            width="32"
            height="13"
            rx="3"
            fill="#f8fafc"
            stroke={ink}
            strokeWidth="2.2"
          />
          <line x1="246" y1="204" x2="246" y2="213" stroke="#cbd5e1" strokeWidth="1.5" />
          <line x1="258" y1="204" x2="258" y2="213" stroke="#cbd5e1" strokeWidth="1.5" />
        </g>
      )}

      {/* Anime Eyes (independent periodic blink) */}
      <g className={isShocked || isLaughing ? undefined : 'hero-part-eyes'} data-part="eyes">
        {isLaughing ? (
          <>
            <path
              d="M159 186 Q176 171 193 186"
              fill="none"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M227 186 Q244 171 261 186"
              fill="none"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            {/* Left Eye */}
            <ellipse cx="176" cy="184" rx="17" ry={eyeHeight / 2 + 3} fill="#ffffff" stroke={ink} strokeWidth="2.5" />
            <ellipse
              cx="178"
              cy="184"
              rx="9.5"
              ry={Math.max(4, eyeHeight / 2)}
              fill={eyeGlow}
              filter={isGod ? `url(#glow-${uid})` : undefined}
            />
            {!isGod && <circle cx="178" cy="185" r="4.2" fill="#090b10" />}
            <circle cx="173" cy="179" r="3.2" fill="#ffffff" />

            {/* Right Eye */}
            <ellipse cx="244" cy="184" rx="17" ry={eyeHeight / 2 + 3} fill="#ffffff" stroke={ink} strokeWidth="2.5" />
            <ellipse
              cx="242"
              cy="184"
              rx="9.5"
              ry={Math.max(4, eyeHeight / 2)}
              fill={eyeGlow}
              filter={isGod ? `url(#glow-${uid})` : undefined}
            />
            {!isGod && <circle cx="242" cy="185" r="4.2" fill="#090b10" />}
            <circle cx="237" cy="179" r="3.2" fill="#ffffff" />
          </>
        )}

        {/* Eyebrows */}
        <path
          d={
            isAngry
              ? `M154 ${162 + browYOffset} L194 ${174 + browYOffset}`
              : isSad
              ? `M154 ${170 + browYOffset} L194 ${162 + browYOffset}`
              : `M154 ${166 + browYOffset} Q174 ${160 + browYOffset} 194 ${166 + browYOffset}`
          }
          fill="none"
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d={
            isAngry
              ? `M266 ${162 + browYOffset} L226 ${174 + browYOffset}`
              : isSad
              ? `M266 ${170 + browYOffset} L226 ${162 + browYOffset}`
              : `M266 ${166 + browYOffset} Q246 ${160 + browYOffset} 226 ${166 + browYOffset}`
          }
          fill="none"
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>

      {/* Glasses Accessory */}
      {avatarConfig.accessory === 'glasses' && (
        <g stroke="#111318" strokeWidth="3.2" fill="rgba(56,189,248,0.12)">
          <rect x="151" y="169" width="48" height="28" rx="5" />
          <rect x="221" y="169" width="48" height="28" rx="5" />
          <line x1="199" y1="181" x2="221" y2="181" />
        </g>
      )}

      {/* Subtle Nose & Expressive Mouth */}
      <path d="M210 198 L206 211 L212 213" fill="none" stroke={skinShadow} strokeWidth="2.4" strokeLinecap="round" />

      {isShocked ? (
        <ellipse cx="210" cy="232" rx="8" ry="11" fill="#7f1d1d" stroke={ink} strokeWidth="2.8" />
      ) : isLaughing ? (
        <path
          d="M190 223 Q210 221 230 223 Q226 244 210 244 Q194 244 190 223 Z"
          fill="#b91c1c"
          stroke={ink}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
      ) : isTalking ? (
        <path
          d="M194 228 Q210 225 226 228 Q224 242 210 242 Q196 242 194 228 Z"
          fill="#991b1b"
          stroke={ink}
          strokeWidth="2.6"
        />
      ) : isAngry ? (
        <path
          d="M194 233 Q210 223 226 233"
          fill="none"
          stroke={ink}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      ) : isSad ? (
        <path
          d="M197 234 Q210 228 223 234"
          fill="none"
          stroke={ink}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M198 231 Q210 235 222 230"
          fill="none"
          stroke={ink}
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}

      {/* Hair Crown & Bangs Styles */}
      <g>
        {avatarConfig.hairStyle === 'spiky' ? (
          <path
            d="M124 166 C112 106, 152 64, 210 64 C268 64, 308 106, 296 166 L284 134 L268 158 L250 116 L224 156 L210 110 L186 156 L162 118 L142 158 Z"
            fill={hairBase}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
        ) : avatarConfig.hairStyle === 'curtains' ? (
          <path
            d="M126 170 C118 96, 160 66, 210 66 C260 66, 302 96, 294 170 C272 130, 238 112, 210 114 C182 112, 148 130, 126 170 Z"
            fill={hairBase}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
        ) : avatarConfig.hairStyle === 'twinbangs' ? (
          <>
            <path
              d="M126 166 C118 98, 160 68, 210 68 C260 68, 302 98, 294 166 L278 136 L248 148 L212 118 L174 148 L142 136 Z"
              fill={hairBase}
              stroke={ink}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
            <path
              d="M134 152 L116 254 L144 236 L148 166 Z"
              fill={hairBase}
              stroke={ink}
              strokeWidth={strokeW - 0.4}
            />
            <path
              d="M286 152 L304 254 L276 236 L272 166 Z"
              fill={hairBase}
              stroke={ink}
              strokeWidth={strokeW - 0.4}
            />
          </>
        ) : (
          /* Messy Shaggy / Default / Swept / Ponytail front */
          <path
            d="M124 168 C114 100, 156 64, 210 64 C264 64, 306 100, 296 168 L278 144 L264 164 L238 122 L216 164 L196 122 L170 164 L146 136 Z"
            fill={hairBase}
            stroke={ink}
            strokeWidth={strokeW}
            strokeLinejoin="round"
          />
        )}
        {/* Asymmetric Hair Side Part & Specular Rim Arc */}
        <path
          d="M168 92 Q222 76 270 100"
          fill="none"
          stroke={hairHighlight}
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.78"
        />
        <path
          d="M258 106 L286 154 L268 148 Z"
          fill={hairBase}
          stroke={ink}
          strokeWidth={strokeW - 1}
          strokeLinejoin="round"
        />
      </g>

      {/* Directional sweatdrop on right temple when shocked/tense */}
      {(isShocked || isSad) && (
        <path
          d="M272 150 C278 164, 282 174, 272 178 C262 174, 266 164, 272 150 Z"
          fill="#38bdf8"
          stroke={ink}
          strokeWidth="2.4"
        />
      )}

      {/* Over-Ear Headphones Accessory */}
      {avatarConfig.accessory === 'headphones' && (
        <g>
          <path
            d="M122 172 C122 68, 298 68, 298 172"
            fill="none"
            stroke="#1e293b"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <rect x="112" y="160" width="22" height="52" rx="9" fill="#0f172a" stroke={ink} strokeWidth="3" />
          <rect x="286" y="160" width="22" height="52" rx="9" fill="#0f172a" stroke={ink} strokeWidth="3" />
          <rect x="116" y="172" width="6" height="28" rx="3" fill={accessoryColor} />
          <rect x="298" y="172" width="6" height="28" rx="3" fill={accessoryColor} />
        </g>
      )}
      </g>

      {/* Pointing Dramatic Hand Foregound (independent gesture lift) */}
      {(isPointing || isTalking || isShocked) && (
        <g className="hero-part-arm" data-part="arm" transform="translate(238, 302)">
          {isPointing ? (
            <path
              d="M0 44 L44 26 L108 18 C118 17, 120 31, 108 33 L62 42 L74 58 L32 70 Z"
              fill={skinBase}
              stroke={ink}
              strokeWidth={strokeW - 0.5}
              strokeLinejoin="round"
            />
          ) : isShocked ? (
            <path
              d="M14 58 L32 22 L48 28 L38 66 Z"
              fill={skinBase}
              stroke={ink}
              strokeWidth={strokeW - 0.8}
              strokeLinejoin="round"
            />
          ) : (
            <path
              d="M18 52 C28 32, 52 28, 58 44 L46 68 L18 68 Z"
              fill={skinBase}
              stroke={ink}
              strokeWidth={strokeW - 0.8}
              strokeLinejoin="round"
            />
          )}
        </g>
      )}
    </svg>
  );
}

/**
 * Renders the live 2D hero SVG cleanly onto an offscreen canvas and returns a PNG Data URL
 * suitable for downloading, locking as reference, or compositing onto Stage/Timeline.
 */
export async function renderHeroSpriteToDataUrl(
  svgElement: SVGSVGElement | null,
  options: {
    backgroundMode: SpriteBackgroundMode;
    size?: number;
  }
): Promise<string> {
  const size = options.size ?? 768;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  if (options.backgroundMode === 'chroma') {
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, size, size);
  } else if (options.backgroundMode === 'dark-sky') {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#070b18');
    grad.addColorStop(0.6, '#111830');
    grad.addColorStop(1, '#1a1f36');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.clearRect(0, 0, size, size);
  }

  if (svgElement) {
    const serializer = new XMLSerializer();
    let svgMarkup = serializer.serializeToString(svgElement);
    if (!svgMarkup.includes('xmlns="http://www.w3.org/2000/svg"')) {
      svgMarkup = svgMarkup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => resolve(null);
        i.src = url;
      });
      if (img) {
        ctx.drawImage(img, 0, 0, size, size);
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return canvas.toDataURL('image/png');
}

/**
 * Generates a clean transparent PNG Data URL for any AvatarConfig + ExpressionId
 * completely offscreen without needing a mounted React SVG ref. Used by the Auto-Build
 * Pose Pack engine and offline cel-shaded fallback.
 */
export async function buildAvatarPoseDataUrl(
  baseAvatar: AvatarConfig,
  expression: ExpressionId,
  size = 512
): Promise<string> {
  const cfg: AvatarConfig = { ...baseAvatar, expression };
  const isGod = expression === 'god-mode';
  const skinBase = cfg.skinColor || '#f2cbb0';
  const skinShadow = shadeHex(skinBase, -28);
  const hairBase = cfg.hairColor || '#1f2430';
  const hairDark = shadeHex(hairBase, -26);
  const hairHighlight = isGod ? '#fde047' : shadeHex(hairBase, 34);
  const outfitBase = cfg.outfitPrimary || '#364152';
  const outfitDark = shadeHex(outfitBase, -28);
  const accentColor = cfg.outfitAccent || '#f59e0b';
  const accessoryColor = cfg.accessoryColor || accentColor;
  const eyeGlow = isGod ? '#facc15' : cfg.eyeColor || '#2563eb';
  const ink = cfg.styleId === 'flash' ? '#0e1116' : '#111319';
  const strokeW = cfg.styleId === 'webcomic' ? 4.8 : cfg.styleId === 'flash' ? 3.4 : 4.4;

  const isAngry = expression === 'angry' || isGod;
  const isSad = expression === 'sad';
  const isShocked = expression === 'shocked';
  const isTalking = expression === 'talking';
  const isPointing = expression === 'pointing';
  const isLaughing = expression === 'laughing';
  const eyeHeight = isShocked ? 18 : isAngry ? 11 : cfg.eyeStyle === 'tired' ? 11 : 14;
  const browY = isAngry ? 4 : isShocked ? -6 : isSad ? -2 : isLaughing ? -4 : 0;

  const auraMarkup = isGod
    ? `<ellipse cx="210" cy="235" rx="185" ry="205" fill="url(#aura-grad)" />
       <circle cx="210" cy="195" r="142" fill="none" stroke="#facc15" stroke-opacity="0.48" stroke-width="3" stroke-dasharray="18 12" />
       <path d="M52 250 L82 208 L68 198 L106 146 L94 138 L128 96" fill="none" stroke="#fef08a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
       <path d="M366 254 L338 206 L354 196 L316 142 L332 132 L296 86" fill="none" stroke="#facc15" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />`
    : '';

  const scarfTail =
    cfg.accessory === 'scarf'
      ? `<path d="M148 296 C108 320, 74 370, 56 416 L108 424 C122 384, 146 346, 172 318 Z" fill="${shadeHex(accessoryColor, -18)}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`
      : '';

  const scarfNeck =
    cfg.accessory === 'scarf'
      ? `<path d="M156 270 C172 258, 248 258, 264 270 L270 308 C236 322, 184 322, 150 308 Z" fill="${accessoryColor}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`
      : '';

  const outfitMarkup =
    cfg.outfitStyle === 'coat'
      ? `<path d="M90 460 L116 310 C125 284, 156 276, 210 276 C264 276, 294 286, 304 316 L330 460 Z" fill="url(#cloth-grad)" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
         <path d="M162 274 L138 332 L182 358 L192 292 Z" fill="${outfitBase}" stroke="${ink}" stroke-width="${strokeW - 0.6}" />
         <path d="M258 274 L276 322 L238 352 L228 292 Z" fill="${outfitBase}" stroke="${ink}" stroke-width="${strokeW - 0.6}" />
         <circle cx="164" cy="316" r="5" fill="${accentColor}" stroke="${ink}" stroke-width="2" />
         <rect x="242" y="346" width="32" height="16" rx="3" fill="${outfitDark}" stroke="${ink}" stroke-width="2" />`
      : cfg.outfitStyle === 'blazer'
      ? `<path d="M96 460 L122 312 C131 286, 162 278, 210 278 C258 278, 288 288, 298 318 L324 460 Z" fill="url(#cloth-grad)" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
         <polygon points="184,278 236,278 210,362" fill="#f1f5f9" stroke="${ink}" stroke-width="2.4" />
         <polygon points="204,296 216,296 220,364 210,378 200,364" fill="${accentColor}" stroke="${ink}" stroke-width="2.2" />
         <rect x="244" y="336" width="30" height="8" rx="2" fill="${accentColor}" stroke="${ink}" stroke-width="1.8" />`
      : cfg.outfitStyle === 'jacket'
      ? `<path d="M92 460 L118 310 C128 282, 160 276, 210 276 C260 276, 290 284, 302 316 L328 460 Z" fill="url(#cloth-grad)" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
         <path d="M180 282 L172 460" stroke="${accentColor}" stroke-width="5" />
         <path d="M240 282 L248 460" stroke="${accentColor}" stroke-width="5" />
         <rect x="246" y="330" width="28" height="18" rx="4" fill="${accentColor}" stroke="${ink}" stroke-width="2" />`
      : cfg.outfitStyle === 'turtleneck'
      ? `<path d="M98 460 L124 312 C133 286, 162 278, 210 278 C258 278, 286 288, 296 318 L322 460 Z" fill="#181b22" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
         <rect x="176" y="256" width="68" height="42" rx="10" fill="#222630" stroke="${ink}" stroke-width="${strokeW - 0.5}" />
         <circle cx="256" cy="340" r="5" fill="${accentColor}" stroke="${ink}" stroke-width="2" />`
      : `<path d="M94 460 L120 312 C131 285, 160 276, 210 276 C260 276, 290 288, 300 318 L326 460 Z" fill="url(#cloth-grad)" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
         <path d="M150 286 C164 252, 256 252, 270 286 C252 308, 168 308, 150 286 Z" fill="${outfitDark}" stroke="${ink}" stroke-width="${strokeW - 0.5}" />
         <line x1="194" y1="306" x2="188" y2="374" stroke="${accentColor}" stroke-width="4" stroke-linecap="round" />
         <line x1="226" y1="306" x2="230" y2="352" stroke="${accentColor}" stroke-width="4" stroke-linecap="round" />
         <rect x="242" y="344" width="32" height="18" rx="4" fill="${outfitDark}" stroke="${ink}" stroke-width="2.2" />
         <line x1="246" y1="349" x2="262" y2="349" stroke="${accentColor}" stroke-width="3" stroke-linecap="round" />`;

  const eyesMarkup = isLaughing
    ? `<path d="M159 186 Q176 171 193 186" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round" />
       <path d="M227 186 Q244 171 261 186" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round" />`
    : `<ellipse cx="176" cy="184" rx="17" ry="${eyeHeight / 2 + 3}" fill="#ffffff" stroke="${ink}" stroke-width="2.5" />
       <ellipse cx="178" cy="184" rx="9.5" ry="${Math.max(4, eyeHeight / 2)}" fill="${eyeGlow}" />
       ${!isGod ? '<circle cx="178" cy="185" r="4.2" fill="#090b10" />' : ''}
       <circle cx="173" cy="179" r="3.2" fill="#ffffff" />
       <ellipse cx="244" cy="184" rx="17" ry="${eyeHeight / 2 + 3}" fill="#ffffff" stroke="${ink}" stroke-width="2.5" />
       <ellipse cx="242" cy="184" rx="9.5" ry="${Math.max(4, eyeHeight / 2)}" fill="${eyeGlow}" />
       ${!isGod ? '<circle cx="242" cy="185" r="4.2" fill="#090b10" />' : ''}
       <circle cx="237" cy="179" r="3.2" fill="#ffffff" />`;

  const browsMarkup = isAngry
    ? `<path d="M154 ${162 + browY} L194 ${174 + browY}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" />
       <path d="M266 ${162 + browY} L226 ${174 + browY}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" />`
    : isSad
    ? `<path d="M154 ${170 + browY} L194 ${162 + browY}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" />
       <path d="M266 ${170 + browY} L226 ${162 + browY}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" />`
    : `<path d="M154 ${166 + browY} Q174 ${160 + browY} 194 ${166 + browY}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" />
       <path d="M266 ${166 + browY} Q246 ${160 + browY} 226 ${166 + browY}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" />`;

  const mouthMarkup = isShocked
    ? `<ellipse cx="210" cy="232" rx="8" ry="11" fill="#7f1d1d" stroke="${ink}" stroke-width="2.8" />`
    : isLaughing
    ? `<path d="M190 223 Q210 221 230 223 Q226 244 210 244 Q194 244 190 223 Z" fill="#b91c1c" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round" />`
    : isTalking
    ? `<path d="M194 228 Q210 225 226 228 Q224 242 210 242 Q196 242 194 228 Z" fill="#991b1b" stroke="${ink}" stroke-width="2.6" />`
    : isAngry
    ? `<path d="M194 233 Q210 223 226 233" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round" />`
    : isSad
    ? `<path d="M197 234 Q210 228 223 234" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round" />`
    : `<path d="M198 231 Q210 235 222 230" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" />`;

  const sweatDrop = isShocked
    ? `<path d="M272 150 C278 164, 282 174, 272 178 C262 174, 266 164, 272 150 Z" fill="#38bdf8" stroke="${ink}" stroke-width="2.4" />`
    : '';

  const hairBack =
    cfg.hairStyle === 'ponytail'
      ? `<path d="M250 112 C298 98, 330 140, 316 206 C302 184, 286 172, 260 156 Z" fill="${hairDark}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`
      : cfg.hairStyle === 'swept'
      ? `<path d="M126 146 C96 198, 92 276, 118 332 C136 290, 142 250, 150 212 Z" fill="${hairDark}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`
      : '';

  const hairFront =
    cfg.hairStyle === 'spiky'
      ? `<path d="M124 166 C112 106, 152 64, 210 64 C268 64, 308 106, 296 166 L284 134 L268 158 L250 116 L224 156 L210 110 L186 156 L162 118 L142 158 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`
      : cfg.hairStyle === 'curtains'
      ? `<path d="M126 170 C118 96, 160 66, 210 66 C260 66, 302 96, 294 170 C272 130, 238 112, 210 114 C182 112, 148 130, 126 170 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`
      : cfg.hairStyle === 'twinbangs'
      ? `<path d="M126 166 C118 98, 160 68, 210 68 C260 68, 302 98, 294 166 L278 136 L248 148 L212 118 L174 148 L142 136 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
         <path d="M134 152 L116 254 L144 236 L148 166 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW - 0.4}" />
         <path d="M286 152 L304 254 L276 236 L272 166 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW - 0.4}" />`
      : `<path d="M124 168 C114 100, 156 64, 210 64 C264 64, 306 100, 296 168 L278 144 L264 164 L238 122 L216 164 L196 122 L170 164 L146 136 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />`;

  const headphones =
    cfg.accessory === 'headphones'
      ? `<path d="M122 172 C122 68, 298 68, 298 172" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round" />
         <rect x="112" y="160" width="22" height="52" rx="9" fill="#0f172a" stroke="${ink}" stroke-width="3" />
         <rect x="286" y="160" width="22" height="52" rx="9" fill="#0f172a" stroke="${ink}" stroke-width="3" />`
      : '';

  const glasses =
    cfg.accessory === 'glasses'
      ? `<g stroke="#111318" stroke-width="3.2" fill="rgba(56,189,248,0.12)">
           <rect x="151" y="169" width="48" height="28" rx="5" />
           <rect x="221" y="169" width="48" height="28" rx="5" />
           <line x1="199" y1="181" x2="221" y2="181" />
         </g>`
      : '';

  const pointingHand = isPointing
    ? `<g transform="translate(238, 302)">
         <path d="M0 44 L44 26 L108 18 C118 17, 120 31, 108 33 L62 42 L74 58 L32 70 Z" fill="${skinBase}" stroke="${ink}" stroke-width="${strokeW - 0.5}" stroke-linejoin="round" />
       </g>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 460">
    <defs>
      <radialGradient id="aura-grad" cx="50%" cy="46%" r="50%">
        <stop offset="0%" stop-color="#fde047" stop-opacity="0.62" />
        <stop offset="48%" stop-color="#f59e0b" stop-opacity="0.28" />
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="cloth-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${outfitBase}" />
        <stop offset="100%" stop-color="${outfitDark}" />
      </linearGradient>
    </defs>
    ${auraMarkup}
    ${scarfTail}
    ${hairBack}
    ${outfitMarkup}
    <path d="M188 232 L188 284 C196 296, 224 296, 232 284 L232 232 Z" fill="${skinBase}" stroke="${ink}" stroke-width="${strokeW - 0.6}" />
    <path d="M190 236 C202 256, 218 256, 230 236 Z" fill="${skinShadow}" opacity="0.65" />
    ${scarfNeck}
    <g transform="rotate(-1.8 210 250)">
      <path d="M136 176 C122 174, 120 202, 134 210" fill="${skinBase}" stroke="${ink}" stroke-width="${strokeW - 0.5}" />
      <path d="M284 176 C298 174, 300 202, 286 210" fill="${skinBase}" stroke="${ink}" stroke-width="${strokeW - 0.5}" />
      <path d="M136 146 C136 96, 284 96, 284 146 L282 198 C280 226, 238 256, 210 258 C182 256, 140 226, 138 198 Z" fill="${skinBase}" stroke="${ink}" stroke-width="${strokeW}" stroke-linejoin="round" />
      ${eyesMarkup}
      ${browsMarkup}
      ${glasses}
      <path d="M210 198 L206 211 L212 213" fill="none" stroke="${skinShadow}" stroke-width="2.4" stroke-linecap="round" />
      ${mouthMarkup}
      ${sweatDrop}
      ${hairFront}
      <path d="M168 92 Q222 76 270 100" fill="none" stroke="${hairHighlight}" stroke-width="3.5" stroke-linecap="round" opacity="0.78" />
      <path d="M258 106 L286 154 L268 148 Z" fill="${hairBase}" stroke="${ink}" stroke-width="${strokeW - 1}" stroke-linejoin="round" />
      ${headphones}
    </g>
    ${pointingHand}
  </svg>`;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = blobUrl;
    });
    if (img) {
      ctx.drawImage(img, 0, 0, size, size);
    }
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
  return canvas.toDataURL('image/png');
}
