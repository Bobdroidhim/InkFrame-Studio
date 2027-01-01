import DOMPurify from 'dompurify';
import type {
  AvatarConfig,
  ExpressionId,
  HairStyle,
  TimelineScene,
  VectorCastMember,
  VectorCharacterPose,
  VectorRoomAsset,
  VectorScenePlacement,
} from '../types/studio';

const INK_COLOR = '#111319';

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'rect',
  'circle',
  'ellipse',
  'path',
  'polygon',
  'polyline',
  'line',
  'title',
  'desc',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'xmlns',
  'viewbox',
  'id',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'd',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-opacity',
  'opacity',
  'transform',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'clip-path',
  'clip-rule',
  'aria-label',
  'role',
  'preserveaspectratio',
]);

const GRAPHIC_PRIMITIVE_RE = /<(?:[a-z0-9_-]+:)?(?:rect|circle|ellipse|path|polygon|polyline|line|g)\b/i;

function isSafeAttributeValue(attrLower: string, value: string): boolean {
  const v = value.trim();
  const vLower = v.toLowerCase();
  if (
    vLower.includes('javascript:') ||
    vLower.includes('vbscript:') ||
    vLower.includes('data:') ||
    vLower.includes('http://') ||
    vLower.includes('https://') ||
    vLower.includes('//')
  ) {
    return false;
  }
  if ((attrLower === 'fill' || attrLower === 'stroke' || attrLower === 'clip-path') && /url\(/i.test(v)) {
    return /^url\(\s*#[a-zA-Z0-9_-]+\s*\)$/.test(v);
  }
  return true;
}

function scrubUnsafePatternsIteratively(input: string): string {
  let prev = '';
  let curr = input;
  let guard = 0;
  while (curr !== prev && guard < 10) {
    prev = curr;
    guard += 1;
    curr = curr
      .replace(/<\?xml[\s\S]*?\?>/gi, '')
      .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      // Strip dangerous tags including namespaced variants like <svg:script> or nested reconstructions
      .replace(
        /<(?:[a-z0-9_-]+:)?(?:script|foreignObject|iframe|object|embed|applet|link|meta|style|animate[a-z]*|set|use|image|audio|video|a)\b[^>]*>[\s\S]*?<\/(?:[a-z0-9_-]+:)?(?:script|foreignObject|iframe|object|embed|applet|link|meta|style|animate[a-z]*|set|use|image|audio|video|a)>/gi,
        ''
      )
      .replace(
        /<\/?(?:[a-z0-9_-]+:)?(?:script|foreignObject|iframe|object|embed|applet|link|meta|style|animate[a-z]*|set|use|image|audio|video|a)\b[^>]*\/?>/gi,
        ''
      )
      .replace(/\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+(?:[a-z0-9_-]+:)?(?:href|src|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/url\(\s*['"]?(?:https?:|\/\/|javascript:|vbscript:|data:)[^)]*\)/gi, 'none')
      .replace(/(?:javascript|vbscript|data)\s*:/gi, '');
  }
  return curr;
}

function filterSvgDomTree(svgEl: SVGSVGElement): void {
  const walk = (node: Element) => {
    const children = Array.from(node.children);
    for (const child of children) {
      const local = (child.localName || child.tagName.replace(/^[^:]+:/, '')).toLowerCase();
      if (!ALLOWED_SVG_TAGS.has(local)) {
        child.remove();
        continue;
      }
      // Strip non-allowlisted or dangerous attributes
      for (const attr of Array.from(child.attributes)) {
        const attrLower = attr.name.toLowerCase();
        if (
          attrLower.startsWith('on') ||
          !ALLOWED_SVG_ATTRS.has(attrLower) ||
          !isSafeAttributeValue(attrLower, attr.value)
        ) {
          child.removeAttribute(attr.name);
        }
      }
      walk(child);
    }
  };

  for (const attr of Array.from(svgEl.attributes)) {
    const attrLower = attr.name.toLowerCase();
    if (
      attrLower.startsWith('on') ||
      !ALLOWED_SVG_ATTRS.has(attrLower) ||
      !isSafeAttributeValue(attrLower, attr.value)
    ) {
      svgEl.removeAttribute(attr.name);
    }
  }
  walk(svgEl);
}

/**
 * Strictly sanitizes LLM-generated or user-supplied inline SVG markup before rendering.
 * Uses DOMPurify SVG profile + strict DOMParser element/attribute allowlist (and iterative fallback)
 * to strip nested tags, namespaced <svg:script>, on* handlers, <foreignObject>, and external URLs.
 */
export function sanitizeSvgMarkup(
  rawSvg: string,
  options?: { defaultViewBox?: string; transparentBg?: boolean }
): string {
  const defaultViewBox = options?.defaultViewBox || '0 0 1280 720';
  const fallback = options?.transparentBg
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${defaultViewBox}"></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${defaultViewBox}"><rect width="1280" height="720" fill="#e2e8f0"/><rect y="520" width="1280" height="200" fill="#94a3b8" stroke="${INK_COLOR}" stroke-width="4"/></svg>`;

  if (!rawSvg || typeof rawSvg !== 'string') return fallback;

  // Iterative pre-scrub kills nested <sc<script>ript> and namespaced tags before parsing
  let preCleaned = scrubUnsafePatternsIteratively(rawSvg);
  const svgStartMatch = preCleaned.match(/<(?:[a-z0-9_-]+:)?svg\b[\s\S]*<\/(?:[a-z0-9_-]+:)?svg>/i);
  if (!svgStartMatch) return fallback;
  preCleaned = svgStartMatch[0];

  // Browser path: DOMPurify (SVG profile) + strict DOMParser tag/attribute allowlist
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    try {
      const purifier = DOMPurify;
      const purified =
        typeof purifier?.sanitize === 'function'
          ? purifier.sanitize(preCleaned, {
              USE_PROFILES: { svg: true, svgFilters: false },
              FORBID_TAGS: [
                'script',
                'foreignObject',
                'iframe',
                'object',
                'embed',
                'applet',
                'link',
                'meta',
                'style',
                'animate',
                'animateTransform',
                'animateMotion',
                'set',
                'use',
                'image',
                'audio',
                'video',
                'a',
              ],
              FORBID_ATTR: [
                'onload',
                'onclick',
                'onerror',
                'onmouseover',
                'onfocus',
                'onmouseenter',
                'onbegin',
                'onend',
                'href',
                'xlink:href',
                'src',
                'style',
              ],
            })
          : preCleaned;

      const parser = new DOMParser();
      const doc = parser.parseFromString(purified, 'image/svg+xml');
      const parserError = doc.querySelector('parsererror');
      const root = doc.documentElement;
      if (!parserError && root && root.localName.toLowerCase() === 'svg') {
        const svgEl = root as unknown as SVGSVGElement;
        filterSvgDomTree(svgEl);
        svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        if (!svgEl.getAttribute('viewBox')) {
          svgEl.setAttribute('viewBox', defaultViewBox);
        }
        let serialized = new XMLSerializer().serializeToString(svgEl);
        serialized = scrubUnsafePatternsIteratively(serialized);
        if (GRAPHIC_PRIMITIVE_RE.test(serialized)) {
          return serialized;
        }
      }
    } catch {
      // Fall through to strict iterative tag-allowlist cleaner
    }
  }

  // Headless / fallback path: enforce strict tag allowlist via tag-token filter
  let strictHeadless = scrubUnsafePatternsIteratively(preCleaned).replace(
    /<\/?([a-z0-9_-]+:)?([a-zA-Z0-9_-]+)([^>]*)>/gi,
    (full, _ns, tagName: string, attrs: string) => {
      const tagLower = tagName.toLowerCase();
      if (!ALLOWED_SVG_TAGS.has(tagLower)) return '';
      if (full.startsWith('</')) return `</${tagLower}>`;
      const isSelfClose = full.endsWith('/>');
      const cleanAttrs: string[] = [];
      const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(attrs)) !== null) {
        const aName = m[1].toLowerCase();
        const aVal = m[2] ?? m[3] ?? '';
        if (!aName.startsWith('on') && ALLOWED_SVG_ATTRS.has(aName) && isSafeAttributeValue(aName, aVal)) {
          cleanAttrs.push(`${m[1]}="${aVal.replace(/"/g, '&quot;')}"`);
        }
      }
      const attrStr = cleanAttrs.length > 0 ? ` ${cleanAttrs.join(' ')}` : '';
      return `<${tagLower}${attrStr}${isSelfClose ? '/>' : '>'}`;
    }
  );

  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(strictHeadless)) {
    strictHeadless = strictHeadless.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(strictHeadless)) {
    strictHeadless = strictHeadless.replace(/<svg\b/i, `<svg viewBox="${defaultViewBox}"`);
  }
  if (!GRAPHIC_PRIMITIVE_RE.test(strictHeadless)) {
    return fallback;
  }
  return strictHeadless;
}

export function svgMarkupToDataUrl(svgMarkup: string): string {
  const safe = sanitizeSvgMarkup(svgMarkup);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safe)}`;
}

/**
 * Generates clean, flat storytime-style room SVGs with uniform dark ink outlines (#111319).
 */
export function generateSafeVectorRoomSvg(
  roomId: string,
  roomName: string,
  description = ''
): string {
  const hint = `${roomId} ${roomName} ${description}`.toLowerCase();

  let wallTop = '#dfe7f5';
  let wallBottom = '#cbd5e1';
  let floorFill = '#94a3b8';
  let trimFill = '#64748b';
  let accent = '#0071E3';
  let details = '';

  if (/exam|doctor|clinic|hospital|medical/.test(hint)) {
    wallTop = '#eef6ff';
    wallBottom = '#dbeafe';
    floorFill = '#cbd5e1';
    trimFill = '#93c5fd';
    accent = '#0ea5e9';
    details = `
      <rect x="90" y="95" width="240" height="170" rx="12" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="5"/>
      <line x1="125" y1="145" x2="295" y2="145" stroke="#334155" stroke-width="7" stroke-linecap="round"/>
      <line x1="140" y1="185" x2="275" y2="185" stroke="#64748b" stroke-width="5" stroke-linecap="round"/>
      <line x1="155" y1="220" x2="255" y2="220" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/>
      <rect x="950" y="130" width="220" height="390" rx="10" fill="#f8fafc" stroke="${INK_COLOR}" stroke-width="5"/>
      <line x1="1060" y1="130" x2="1060" y2="520" stroke="${INK_COLOR}" stroke-width="4"/>
      <rect x="980" y="175" width="55" height="90" rx="6" fill="#bae6fd" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="1085" y="175" width="55" height="90" rx="6" fill="#bae6fd" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="590" y="95" width="110" height="110" rx="14" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="4"/>
      <rect x="633" y="116" width="24" height="68" rx="4" fill="#ef4444" stroke="${INK_COLOR}" stroke-width="3"/>
      <rect x="611" y="138" width="68" height="24" rx="4" fill="#ef4444" stroke="${INK_COLOR}" stroke-width="3"/>
    `;
  } else if (/class|school|hall|locker|office|boardroom|court/.test(hint)) {
    wallTop = '#fef3c7';
    wallBottom = '#fde68a';
    floorFill = '#d6b48c';
    trimFill = '#b45309';
    accent = '#0071E3';
    details = `
      <rect x="330" y="95" width="620" height="250" rx="10" fill="#1e3a2f" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="348" y="113" width="584" height="214" rx="4" fill="#234739" stroke="#f59e0b" stroke-width="3"/>
      <line x1="395" y1="165" x2="610" y2="165" stroke="#e2e8f0" stroke-width="5" stroke-linecap="round" opacity="0.7"/>
      <line x1="395" y1="210" x2="540" y2="210" stroke="#e2e8f0" stroke-width="5" stroke-linecap="round" opacity="0.55"/>
      <rect x="85" y="115" width="170" height="225" rx="8" fill="#bae6fd" stroke="${INK_COLOR}" stroke-width="5"/>
      <line x1="170" y1="115" x2="170" y2="340" stroke="${INK_COLOR}" stroke-width="4"/>
      <line x1="85" y1="227" x2="255" y2="227" stroke="${INK_COLOR}" stroke-width="4"/>
      <circle cx="1105" cy="145" r="46" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="5"/>
      <line x1="1105" y1="145" x2="1105" y2="118" stroke="${INK_COLOR}" stroke-width="5" stroke-linecap="round"/>
      <line x1="1105" y1="145" x2="1126" y2="156" stroke="#ef4444" stroke-width="4" stroke-linecap="round"/>
    `;
  } else if (/street|alley|outside|city|rooftop|park|night|bridge|station/.test(hint)) {
    const isNight = /night|alley|rooftop|dark|midnight/.test(hint);
    wallTop = isNight ? '#1e293b' : '#7dd3fc';
    wallBottom = isNight ? '#334155' : '#bae6fd';
    floorFill = isNight ? '#334155' : '#64748b';
    trimFill = isNight ? '#475569' : '#94a3b8';
    accent = isNight ? '#facc15' : '#fb923c';
    details = `
      <circle cx="1040" cy="125" r="48" fill="${isNight ? '#fef08a' : '#fde047'}" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="70" y="210" width="190" height="310" fill="${isNight ? '#0f172a' : '#cbd5e1'}" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="290" y="160" width="220" height="360" fill="${isNight ? '#1e293b' : '#e2e8f0'}" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="890" y="185" width="250" height="335" fill="${isNight ? '#0f172a' : '#cbd5e1'}" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="110" y="255" width="42" height="48" rx="4" fill="${accent}" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="180" y="255" width="42" height="48" rx="4" fill="${accent}" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="335" y="210" width="48" height="54" rx="4" fill="#e0f2fe" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="415" y="210" width="48" height="54" rx="4" fill="${accent}" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="945" y="240" width="52" height="56" rx="4" fill="${accent}" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <rect x="1030" y="240" width="52" height="56" rx="4" fill="#e0f2fe" stroke="${INK_COLOR}" stroke-width="3.5"/>
      <line x1="0" y1="615" x2="1280" y2="615" stroke="#f8fafc" stroke-width="6" stroke-dasharray="48 34" opacity="0.55"/>
    `;
  } else {
    // Cozy bedroom / apartment / living room interior
    wallTop = '#f1f5f9';
    wallBottom = '#e2e8f0';
    floorFill = '#c4a484';
    trimFill = '#92400e';
    accent = '#0071E3';
    details = `
      <rect x="450" y="100" width="380" height="210" rx="14" fill="#bae6fd" stroke="${INK_COLOR}" stroke-width="6"/>
      <line x1="640" y1="100" x2="640" y2="310" stroke="${INK_COLOR}" stroke-width="5"/>
      <line x1="450" y1="205" x2="830" y2="205" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="115" y="125" width="160" height="200" rx="10" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="140" y="150" width="110" height="150" rx="6" fill="#38bdf8" stroke="${INK_COLOR}" stroke-width="4"/>
      <rect x="955" y="255" width="225" height="265" rx="10" fill="#f8fafc" stroke="${INK_COLOR}" stroke-width="5"/>
      <line x1="955" y1="340" x2="1180" y2="340" stroke="${INK_COLOR}" stroke-width="4"/>
      <line x1="955" y1="425" x2="1180" y2="425" stroke="${INK_COLOR}" stroke-width="4"/>
      <rect x="990" y="280" width="30" height="58" rx="4" fill="#f43f5e" stroke="${INK_COLOR}" stroke-width="3"/>
      <rect x="1028" y="288" width="28" height="50" rx="4" fill="#0071E3" stroke="${INK_COLOR}" stroke-width="3"/>
      <rect x="1064" y="276" width="32" height="62" rx="4" fill="#10b981" stroke="${INK_COLOR}" stroke-width="3"/>
    `;
  }

  const indoorShafts = !/street|alley|outside|city|rooftop|park|night|bridge|station/.test(hint)
    ? `<polygon points="150,115 390,115 510,520 210,520" fill="#ffffff" opacity="0.14"/>
       <polygon points="560,100 840,100 960,520 640,520" fill="#ffffff" opacity="0.1"/>`
    : '';

  const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
    <defs>
      <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${wallTop}"/>
        <stop offset="100%" stop-color="${wallBottom}"/>
      </linearGradient>
    </defs>
    <rect width="1280" height="520" fill="url(#wallGrad)"/>
    ${details}
    ${indoorShafts}
    <rect y="502" width="1280" height="22" fill="${trimFill}" stroke="${INK_COLOR}" stroke-width="4"/>
    <rect y="520" width="1280" height="200" fill="${floorFill}" stroke="${INK_COLOR}" stroke-width="5"/>
    <line x1="180" y1="520" x2="40" y2="720" stroke="${INK_COLOR}" stroke-width="2.5" opacity="0.22"/>
    <line x1="1100" y1="520" x2="1240" y2="720" stroke="${INK_COLOR}" stroke-width="2.5" opacity="0.22"/>
  </svg>`;

  return sanitizeSvgMarkup(raw, { defaultViewBox: '0 0 1280 720' });
}

/**
 * Generates clean lightweight inline SVG props for specific storytime visual gags.
 */
export function generateSafeVectorPropSvg(propId: string, label = ''): string {
  const key = (propId || 'none').toLowerCase();
  if (key === 'none') return '';

  let inner = '';
  if (key === 'exam-table') {
    inner = `
      <rect x="30" y="95" width="260" height="36" rx="14" fill="#e0f2fe" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="44" y="75" width="70" height="26" rx="12" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="65" y="131" width="18" height="72" rx="6" fill="#94a3b8" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="237" y="131" width="18" height="72" rx="6" fill="#94a3b8" stroke="${INK_COLOR}" stroke-width="5"/>
    `;
  } else if (key === 'radio-notes') {
    inner = `
      <rect x="60" y="88" width="190" height="106" rx="16" fill="#f59e0b" stroke="${INK_COLOR}" stroke-width="6"/>
      <line x1="92" y1="88" x2="138" y2="38" stroke="${INK_COLOR}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="115" cy="142" r="28" fill="#1e293b" stroke="${INK_COLOR}" stroke-width="5"/>
      <circle cx="195" cy="142" r="28" fill="#1e293b" stroke="${INK_COLOR}" stroke-width="5"/>
      <circle cx="240" cy="48" r="10" fill="#0071E3" stroke="${INK_COLOR}" stroke-width="4"/>
      <line x1="250" y1="48" x2="250" y2="20" stroke="${INK_COLOR}" stroke-width="4"/>
    `;
  } else if (key === 'brick-castle') {
    inner = `
      <rect x="52" y="76" width="216" height="128" fill="#ef4444" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="52" y="44" width="44" height="36" fill="#ef4444" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="138" y="44" width="44" height="36" fill="#ef4444" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="224" y="44" width="44" height="36" fill="#ef4444" stroke="${INK_COLOR}" stroke-width="5"/>
      <path d="M128 204 L128 136 A32 32 0 0 1 192 136 L192 204 Z" fill="#1e293b" stroke="${INK_COLOR}" stroke-width="5"/>
    `;
  } else if (key === 'note') {
    inner = `
      <rect x="80" y="34" width="160" height="162" rx="10" fill="#fef08a" stroke="${INK_COLOR}" stroke-width="6"/>
      <line x1="108" y1="74" x2="212" y2="74" stroke="${INK_COLOR}" stroke-width="5" stroke-linecap="round"/>
      <line x1="108" y1="108" x2="202" y2="108" stroke="${INK_COLOR}" stroke-width="5" stroke-linecap="round"/>
      <line x1="108" y1="142" x2="180" y2="142" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/>
    `;
  } else if (key === 'phone') {
    inner = `
      <rect x="106" y="24" width="108" height="176" rx="18" fill="#1e293b" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="118" y="42" width="84" height="134" rx="10" fill="#38bdf8" stroke="${INK_COLOR}" stroke-width="4"/>
      <rect x="130" y="68" width="60" height="30" rx="6" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="4"/>
    `;
  } else if (key === 'money-bag') {
    inner = `
      <ellipse cx="160" cy="142" rx="64" ry="56" fill="#22c55e" stroke="${INK_COLOR}" stroke-width="6"/>
      <polygon points="124,94 196,94 182,56 138,56" fill="#4ade80" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="128" y="88" width="64" height="14" rx="6" fill="#facc15" stroke="${INK_COLOR}" stroke-width="4"/>
    `;
  } else if (key === 'laptop') {
    inner = `
      <rect x="64" y="44" width="192" height="118" rx="12" fill="#334155" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="78" y="58" width="164" height="90" rx="6" fill="#7dd3fc" stroke="${INK_COLOR}" stroke-width="4"/>
      <polygon points="44,164 276,164 294,194 26,194" fill="#94a3b8" stroke="${INK_COLOR}" stroke-width="6"/>
    `;
  } else if (key === 'book') {
    inner = `
      <rect x="72" y="34" width="176" height="156" rx="10" fill="#0071E3" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="72" y="34" width="28" height="156" rx="6" fill="#0369a1" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="120" y="64" width="102" height="32" rx="6" fill="#fef08a" stroke="${INK_COLOR}" stroke-width="4"/>
      <polygon points="196,190 218,190 218,214 207,204 196,214" fill="#f43f5e" stroke="${INK_COLOR}" stroke-width="4"/>
    `;
  } else if (key === 'trophy') {
    inner = `
      <path d="M98 44 L222 44 L206 122 Q160 156 114 122 Z" fill="#facc15" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="146" y="138" width="28" height="36" fill="#eab308" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="112" y="172" width="96" height="26" rx="6" fill="#78350f" stroke="${INK_COLOR}" stroke-width="5"/>
    `;
  } else if (key === 'coffee-cup') {
    inner = `
      <path d="M92 84 L208 84 L194 176 Q150 190 106 176 Z" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="6"/>
      <path d="M204 98 Q238 98 238 128 Q238 154 198 154" fill="none" stroke="${INK_COLOR}" stroke-width="8"/>
      <rect x="86" y="72" width="128" height="18" rx="8" fill="#cbd5e1" stroke="${INK_COLOR}" stroke-width="5"/>
      <path d="M126 54 Q134 36 126 22 M162 54 Q170 36 162 22" fill="none" stroke="#94a3b8" stroke-width="5" stroke-linecap="round"/>
    `;
  } else if (key === 'megaphone') {
    inner = `
      <polygon points="74,98 214,44 214,172 74,126" fill="#f43f5e" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="94" y="128" width="28" height="58" rx="8" fill="#334155" stroke="${INK_COLOR}" stroke-width="5"/>
      <path d="M236 82 Q256 108 236 134 M258 68 Q284 108 258 148" fill="none" stroke="#facc15" stroke-width="6" stroke-linecap="round"/>
    `;
  } else if (key === 'briefcase') {
    inner = `
      <rect x="60" y="68" width="200" height="130" rx="14" fill="#78350f" stroke="${INK_COLOR}" stroke-width="6"/>
      <rect x="122" y="42" width="76" height="28" rx="8" fill="none" stroke="${INK_COLOR}" stroke-width="7"/>
      <line x1="60" y1="118" x2="260" y2="118" stroke="${INK_COLOR}" stroke-width="5"/>
      <rect x="146" y="108" width="28" height="22" rx="4" fill="#facc15" stroke="${INK_COLOR}" stroke-width="4"/>
    `;
  } else if (key === 'chalkboard') {
    inner = `
      <rect x="46" y="40" width="228" height="142" rx="8" fill="#1e3a2f" stroke="#b45309" stroke-width="9"/>
      <line x1="80" y1="84" x2="210" y2="84" stroke="#f8fafc" stroke-width="6" stroke-linecap="round"/>
      <line x1="80" y1="120" x2="176" y2="120" stroke="#facc15" stroke-width="6" stroke-linecap="round"/>
    `;
  } else {
    inner = `
      <rect x="68" y="54" width="184" height="116" rx="18" fill="#facc15" stroke="${INK_COLOR}" stroke-width="6"/>
      <circle cx="160" cy="112" r="28" fill="#ffffff" stroke="${INK_COLOR}" stroke-width="5"/>
    `;
  }

  const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220" aria-label="${label.replace(/[^a-zA-Z0-9 _-]/g, '')}">${inner}</svg>`;
  return sanitizeSvgMarkup(raw, { defaultViewBox: '0 0 320 220', transparentBg: true });
}

/**
 * Draws crisp 60fps geometric storytime prop overlays directly on Canvas 2D with pop-in spring animation.
 */
export function drawVectorPropOverlay(
  ctx: CanvasRenderingContext2D,
  propId: string | undefined,
  W: number,
  H: number,
  sceneElapsed: number,
  isPlaying: boolean,
  anchorXPercent = 0,
  propImg?: HTMLImageElement | null
): void {
  const key = (propId || 'none').toLowerCase().trim();
  if (!key || key === 'none') return;

  const S = W / 1280;
  const popProgress = isPlaying ? Math.min(1, sceneElapsed / 0.28) : 1;
  const spring = popProgress < 1 ? 0.55 + Math.sin(popProgress * Math.PI * 0.72) * 0.55 : 1;
  const cx = W / 2 + (anchorXPercent / 100) * W;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (key === 'exam-table') {
    const ty = H * 0.68;
    ctx.translate(cx, ty);
    ctx.scale(spring, spring);
    ctx.fillStyle = '#0f172a';
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.ellipse(0, 128 * S, 230 * S, 22 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Legs
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 5 * S;
    ctx.beginPath();
    ctx.roundRect(-180 * S, 36 * S, 22 * S, 86 * S, 6 * S);
    ctx.roundRect(158 * S, 36 * S, 22 * S, 86 * S, 6 * S);
    ctx.fill();
    ctx.stroke();

    // Padded top
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.roundRect(-220 * S, -8 * S, 440 * S, 46 * S, 16 * S);
    ctx.fill();
    ctx.stroke();

    // Paper sheet roll & pillow
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-204 * S, -28 * S, 96 * S, 26 * S, 12 * S);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (key === 'radio-notes') {
    const rx = cx + 220 * S;
    const ry = H * 0.66;
    const pulse = isPlaying ? 1 + Math.sin(sceneElapsed * 11) * 0.03 : 1;
    ctx.translate(rx, ry);
    ctx.scale(spring * pulse, spring * pulse);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 5 * S;
    ctx.beginPath();
    ctx.roundRect(-78 * S, -42 * S, 156 * S, 88 * S, 14 * S);
    ctx.fill();
    ctx.stroke();

    // Speakers
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(-34 * S, 6 * S, 22 * S, 0, Math.PI * 2);
    ctx.arc(34 * S, 6 * S, 22 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Antenna
    ctx.beginPath();
    ctx.moveTo(-42 * S, -42 * S);
    ctx.lineTo(14 * S, -86 * S);
    ctx.stroke();

    // Animated floating musical notes
    for (let i = 0; i < 3; i++) {
      const floatT = (sceneElapsed * 1.1 + i * 0.34) % 1;
      const nx = (-20 + i * 32 + Math.sin(floatT * 6 + i) * 10) * S;
      const ny = (-74 - floatT * 66) * S;
      ctx.globalAlpha = 1 - floatT;
      ctx.fillStyle = i % 2 === 0 ? '#0071E3' : '#f43f5e';
      ctx.beginPath();
      ctx.arc(nx, ny, 7 * S, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(nx + 6 * S, ny);
      ctx.lineTo(nx + 6 * S, ny - 22 * S);
      ctx.lineTo(nx + 16 * S, ny - 18 * S);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (key === 'brick-castle') {
    const bx = W * 0.78;
    const by = H * 0.65;
    ctx.translate(bx, by);
    ctx.scale(spring, spring);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = 5 * S;
    ctx.beginPath();
    ctx.rect(-105 * S, -60 * S, 210 * S, 130 * S);
    ctx.fill();
    ctx.stroke();
    // Battlements
    for (const mx of [-105, -24, 57]) {
      ctx.beginPath();
      ctx.rect(mx * S, -92 * S, 48 * S, 34 * S);
      ctx.fill();
      ctx.stroke();
    }
    // Arch gate
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 12 * S, 34 * S, Math.PI, 0);
    ctx.lineTo(34 * S, 70 * S);
    ctx.lineTo(-34 * S, 70 * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Fallback for note, phone, money-bag, laptop, or custom sanitized LLM SVG prop image
  if (propImg && propImg.complete && propImg.naturalWidth > 0) {
    const px = W * 0.77;
    const py = H * 0.56;
    const floatY = isPlaying ? Math.sin(sceneElapsed * 2.8) * 6 * S : 0;
    ctx.translate(px, py + floatY);
    ctx.scale(spring, spring);
    const pw = 240 * S;
    const ph = (propImg.height / Math.max(1, propImg.width)) * pw;
    ctx.drawImage(propImg, -pw / 2, -ph / 2, pw, ph);
    ctx.restore();
    return;
  }

  // Built-in Canvas fallback for note / phone / laptop / money-bag / book / trophy / coffee-cup / megaphone / briefcase / chalkboard
  const px = W * 0.78;
  const py = H * 0.54;
  ctx.translate(px, py + (isPlaying ? Math.sin(sceneElapsed * 2.4) * 5 * S : 0));
  ctx.scale(spring, spring);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 5 * S;
  if (key === 'phone') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-48 * S, -82 * S, 96 * S, 164 * S, 16 * S);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(-38 * S, -66 * S, 76 * S, 128 * S, 8 * S);
    ctx.fill();
    ctx.stroke();
  } else if (key === 'note') {
    ctx.rotate(-0.08);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.roundRect(-64 * S, -74 * S, 128 * S, 148 * S, 8 * S);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-42 * S, -36 * S);
    ctx.lineTo(42 * S, -36 * S);
    ctx.moveTo(-42 * S, -6 * S);
    ctx.lineTo(36 * S, -6 * S);
    ctx.moveTo(-42 * S, 24 * S);
    ctx.lineTo(22 * S, 24 * S);
    ctx.stroke();
  } else if (key === 'book') {
    ctx.fillStyle = '#0071E3';
    ctx.beginPath();
    ctx.roundRect(-62 * S, -74 * S, 124 * S, 148 * S, 10 * S);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.roundRect(-36 * S, -42 * S, 74 * S, 26 * S, 4 * S);
    ctx.fill();
    ctx.stroke();
  } else if (key === 'trophy') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-52 * S, -64 * S);
    ctx.lineTo(52 * S, -64 * S);
    ctx.lineTo(36 * S, 10 * S);
    ctx.lineTo(-36 * S, 10 * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect(-42 * S, 24 * S, 84 * S, 24 * S, 6 * S);
    ctx.fill();
    ctx.stroke();
  } else if (key === 'coffee-cup') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-46 * S, -38 * S, 92 * S, 84 * S, 14 * S);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(48 * S, 4 * S, 20 * S, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();
  } else if (key === 'megaphone') {
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.moveTo(-54 * S, -14 * S);
    ctx.lineTo(54 * S, -56 * S);
    ctx.lineTo(54 * S, 46 * S);
    ctx.lineTo(-54 * S, 14 * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (key === 'briefcase') {
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect(-78 * S, -48 * S, 156 * S, 102 * S, 12 * S);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(-14 * S, -6 * S, 28 * S, 20 * S, 4 * S);
    ctx.fill();
    ctx.stroke();
  } else if (key === 'chalkboard') {
    ctx.fillStyle = '#1e3a2f';
    ctx.beginPath();
    ctx.roundRect(-86 * S, -56 * S, 172 * S, 112 * S, 8 * S);
    ctx.fill();
    ctx.stroke();
  } else if (key === 'money-bag') {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(0, 14 * S, 56 * S, 48 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(-28 * S, -40 * S, 56 * S, 14 * S, 6 * S);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.roundRect(-68 * S, -48 * S, 136 * S, 96 * S, 14 * S);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawHairBackAndCrown(
  ctx: CanvasRenderingContext2D,
  hairStyle: HairStyle,
  hairColor: string,
  outlineColor: string,
  headR: number,
  strokeW: number
): void {
  ctx.save();
  ctx.fillStyle = hairColor;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = strokeW;
  ctx.lineJoin = 'round';

  if (hairStyle === 'ponytail') {
    ctx.beginPath();
    ctx.ellipse(-headR * 0.95, -headR * 0.15, headR * 0.45, headR * 0.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (hairStyle === 'twinbangs') {
    ctx.beginPath();
    ctx.ellipse(-headR * 0.92, headR * 0.15, headR * 0.32, headR * 0.72, 0.15, 0, Math.PI * 2);
    ctx.ellipse(headR * 0.92, headR * 0.15, headR * 0.32, headR * 0.72, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawHairFront(
  ctx: CanvasRenderingContext2D,
  hairStyle: HairStyle,
  hairColor: string,
  outlineColor: string,
  headR: number,
  strokeW: number
): void {
  ctx.save();
  ctx.fillStyle = hairColor;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = strokeW;
  ctx.lineJoin = 'round';

  if (hairStyle === 'spiky') {
    ctx.beginPath();
    ctx.moveTo(-headR * 0.96, -headR * 0.18);
    ctx.lineTo(-headR * 0.98, -headR * 0.92);
    ctx.lineTo(-headR * 0.42, -headR * 0.72);
    ctx.lineTo(0, -headR * 1.24);
    ctx.lineTo(headR * 0.46, -headR * 0.76);
    ctx.lineTo(headR * 0.96, -headR * 0.94);
    ctx.lineTo(headR * 0.94, -headR * 0.18);
    ctx.quadraticCurveTo(0, -headR * 0.56, -headR * 0.96, -headR * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (hairStyle === 'curtains') {
    ctx.beginPath();
    ctx.arc(0, -headR * 0.1, headR * 1.04, Math.PI * 1.05, Math.PI * 1.95);
    ctx.quadraticCurveTo(headR * 0.45, -headR * 0.08, headR * 0.08, -headR * 0.42);
    ctx.quadraticCurveTo(-headR * 0.45, -headR * 0.08, -headR * 1.02, -headR * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Classic clean storytime swoop (shaggy / swept / ponytail / twinbangs crown)
    ctx.beginPath();
    ctx.arc(0, -headR * 0.08, headR * 1.03, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(headR * 0.35, -headR * 0.48, -headR * 0.15, -headR * 0.32);
    ctx.quadraticCurveTo(-headR * 0.65, -headR * 0.18, -headR * 1.01, -headR * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a rigged hierarchical 2D geometric vector puppet (hips -> spine/torso -> neck/head,
 * parent-child shoulder/elbow/wrist limbs, anticipation squash-and-stretch, strict speaker phoneme
 * lip-sync vs silent listener gaze/head-tilt reactions) smoothly at 60fps onto Canvas 2D.
 */
function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function drawGeometricVectorPuppet(
  ctx: CanvasRenderingContext2D,
  placement: VectorScenePlacement,
  member: VectorCastMember,
  W: number,
  H: number,
  sceneElapsed: number,
  isPlaying: boolean,
  options?: {
    audioAmplitude?: number;
    lipSync?: boolean;
    speakerXPercent?: number;
    propAnchorXPercent?: number;
  }
): void {
  const S = W / 1280;
  const charScale = (placement.scale ?? 1) * S;
  const outline = member.outlineColor || INK_COLOR;
  const strokeW = Math.max(2.8, 4.6 * charScale);
  const expr = placement.expression || 'talking';
  const pose: VectorCharacterPose = placement.pose || 'standing';

  const anchorX = W / 2 + ((placement.xPercent ?? 0) / 100) * W;
  const floorY = H * 0.875 + ((placement.yOffsetPercent ?? 0) / 100) * H;
  const flipDir = placement.flip ? -1 : 1;

  // Strict speaker vs listener state:
  // Talking ONLY when explicitly marked speaker (never animate open mouth on silent listeners)
  const isSpeaker = placement.talking === true;

  // Gaze & head orientation target: speaker faces target/audience/prop; silent listener tracks speaker
  let worldTargetDx = flipDir;
  if (typeof placement.lookX === 'number') {
    worldTargetDx = placement.lookX;
  } else if (placement.lookAt === 'left') {
    worldTargetDx = -1;
  } else if (placement.lookAt === 'right') {
    worldTargetDx = 1;
  } else if (placement.lookAt === 'center') {
    worldTargetDx = 0;
  } else if (placement.lookAt === 'prop' && typeof options?.propAnchorXPercent === 'number') {
    worldTargetDx = Math.sign(options.propAnchorXPercent - (placement.xPercent ?? 0)) || flipDir;
  } else if (!isSpeaker && typeof options?.speakerXPercent === 'number') {
    const diff = options.speakerXPercent - (placement.xPercent ?? 0);
    worldTargetDx = Math.abs(diff) > 2 ? Math.sign(diff) : flipDir;
  } else if (placement.lookAt === 'speaker' && typeof options?.speakerXPercent === 'number') {
    const diff = options.speakerXPercent - (placement.xPercent ?? 0);
    worldTargetDx = Math.abs(diff) > 2 ? Math.sign(diff) : flipDir;
  } else if (pose === 'walking' || placement.lookAt === 'movement') {
    worldTargetDx = flipDir;
  }

  const localGazeSweep = isPlaying ? Math.sin(sceneElapsed * 1.45 + (placement.xPercent ?? 0) * 0.1) * 0.22 : 0;
  const localLook = Math.max(-1.1, Math.min(1.1, worldTargetDx * flipDir * 0.76 + localGazeSweep));

  // Audio/phoneme mouth amplitude strictly zero for silent listeners
  const amp = isSpeaker
    ? typeof options?.audioAmplitude === 'number' && options.audioAmplitude > 0.02
      ? options.audioAmplitude
      : isPlaying
      ? 0.28 + 0.56 * Math.abs(Math.sin(sceneElapsed * 12.6))
      : 0.22
    : 0;

  // Hierarchical anticipation + easeOutBack entrance squash-and-stretch (0.38s)
  const tEnt = isPlaying ? Math.min(1, Math.max(0, sceneElapsed / 0.38)) : 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const backEase = tEnt < 1 ? 1 + c3 * Math.pow(tEnt - 1, 3) + c1 * Math.pow(tEnt - 1, 2) : 1;
  const entranceStretchY = tEnt < 1 ? Math.max(0.86, Math.min(1.12, 0.88 + backEase * 0.12)) : 1;
  const entranceSquashX = 2 - entranceStretchY;

  const talkBounce = isPlaying && isSpeaker && amp > 0.05 ? -Math.abs(Math.sin(sceneElapsed * 13.5)) * 4.5 * amp * charScale : 0;
  const breathY = isPlaying ? easeInOutCubic(0.5 + 0.5 * Math.sin(sceneElapsed * 2.2 + anchorX * 0.01)) * 4.2 * charScale : 0;

  // Low-angle feet close-up shot
  if (pose === 'low-angle-feet') {
    ctx.save();
    ctx.translate(anchorX, H * 0.84);
    ctx.scale(placement.flip ? -charScale : charScale, charScale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.fillStyle = 'rgba(11, 13, 17, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 32, 220, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    const stepOffset = isPlaying ? Math.sin(sceneElapsed * 6) * 14 : 0;
    for (const side of [-1, 1]) {
      const sx = side * 78;
      const sy = side === -1 ? stepOffset : -stepOffset;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 42;
      ctx.beginPath();
      ctx.moveTo(sx * 0.72, -230);
      ctx.lineTo(sx, sy - 20);
      ctx.stroke();
      ctx.strokeStyle = member.pantsColor;
      ctx.lineWidth = 32;
      ctx.beginPath();
      ctx.moveTo(sx * 0.72, -230);
      ctx.lineTo(sx, sy - 20);
      ctx.stroke();

      ctx.fillStyle = member.shoeColor || '#f43f5e';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(sx - 44, sy - 28, 96, 56, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(sx - 44, sy + 10, 96, 18, 8);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Lying-down pose (e.g. exam table or bed)
  if (pose === 'lying-down') {
    ctx.save();
    ctx.translate(anchorX, floorY - 125 * charScale + breathY * 0.4);
    ctx.scale(placement.flip ? -charScale : charScale, charScale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawTube = (x1: number, y1: number, x2: number, y2: number, w: number, col: string) => {
      ctx.strokeStyle = outline;
      ctx.lineWidth = w + strokeW * 1.9;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    drawTube(45, -18, 162, -14, 24, member.pantsColor);
    drawTube(45, -8, 158, 2, 24, member.pantsColor);
    drawTube(-62, -20, 52, -18, 56, member.shirtColor);
    drawTube(-45, 4, 26, 14, 18, member.shirtColor);
    ctx.fillStyle = member.skinColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.arc(32, 16, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.translate(-108, -32);
    ctx.rotate(-0.18);
    const headR = 54;
    drawHairBackAndCrown(ctx, member.hairStyle, member.hairColor, outline, headR, strokeW);
    ctx.fillStyle = member.skinColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawHairFront(ctx, member.hairStyle, member.hairColor, outline, headR, strokeW);
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.arc(16 + localLook * 2, -6, 5.5, 0, Math.PI * 2);
    ctx.arc(-8 + localLook * 2, -6, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    if (isSpeaker && amp > 0.14) {
      ctx.arc(6, 20, 7 + amp * 5, 0, Math.PI * 2);
    } else {
      ctx.arc(6, 19, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Grounded hierarchical rig root (hips -> legs + torso -> arms + head)
  ctx.save();
  ctx.translate(anchorX, floorY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Ground contact floor shadow
  ctx.fillStyle = 'rgba(11, 13, 17, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 4 * charScale, (pose === 'sitting' ? 76 : 64) * charScale, 15 * charScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(flipDir * charScale * entranceSquashX, charScale * entranceStretchY);

  // Hierarchical 2-segment bone limb helper using shoulder/elbow angle kinematics
  const drawBoneChain = (
    originX: number,
    originY: number,
    upperAngleRad: number,
    upperLen: number,
    forearmBendRad: number,
    lowerLen: number,
    width: number,
    color: string
  ): { endX: number; endY: number } => {
    const jx = originX + Math.sin(upperAngleRad) * upperLen;
    const jy = originY + Math.cos(upperAngleRad) * upperLen;
    const totalLowerAngle = upperAngleRad + forearmBendRad;
    const ex = jx + Math.sin(totalLowerAngle) * lowerLen;
    const ey = jy + Math.cos(totalLowerAngle) * lowerLen;

    ctx.strokeStyle = outline;
    ctx.lineWidth = width + strokeW * 1.9;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(jx, jy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(jx, jy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    return { endX: ex, endY: ey };
  };

  const drawBallHand = (hx: number, hy: number) => {
    ctx.fillStyle = member.skinColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.arc(hx, hy, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };

  const drawShoe = (sx: number, sy: number) => {
    ctx.fillStyle = member.shoeColor || '#334155';
    ctx.strokeStyle = outline;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.roundRect(sx - 12, sy - 8, 34, 18, 9);
    ctx.fill();
    ctx.stroke();
  };

  if (pose === 'sitting') {
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = outline;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.roundRect(-42, -92, 84, 18, 8);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-24, -74);
    ctx.lineTo(-30, 0);
    ctx.moveTo(24, -74);
    ctx.lineTo(30, 0);
    ctx.stroke();
  }

  const hipY = pose === 'sitting' ? -98 : -118 + talkBounce * 0.45;
  const walkPhase = pose === 'walking' && isPlaying ? sceneElapsed * 7.5 : 0;

  // Lower-body leg chain anchored to hips
  if (pose === 'sitting') {
    const legR = drawBoneChain(10, hipY, 1.32, 38, -1.28, 72, 21, member.pantsColor);
    drawShoe(legR.endX, Math.min(-4, legR.endY));
    const legL = drawBoneChain(-10, hipY, 1.32, 38, -1.28, 72, 21, member.pantsColor);
    drawShoe(legL.endX, Math.min(-4, legL.endY));
  } else if (pose === 'shocked') {
    const legL = drawBoneChain(-18, hipY, -0.26, 62, 0.34, 58, 21, member.pantsColor);
    const legR = drawBoneChain(18, hipY, 0.26, 62, -0.34, 58, 21, member.pantsColor);
    drawShoe(legL.endX, -4);
    drawShoe(legR.endX, -4);
  } else if (pose === 'walking') {
    const sw = Math.sin(walkPhase) * 0.56;
    const kneeBendA = Math.max(0, -Math.cos(walkPhase)) * 0.55;
    const kneeBendB = Math.max(0, Math.cos(walkPhase)) * 0.55;
    const legL = drawBoneChain(-16, hipY, -sw, 60, -kneeBendB, 58, 21, member.pantsColor);
    drawShoe(legL.endX, Math.min(-4, legL.endY));
    const legR = drawBoneChain(16, hipY, sw, 60, -kneeBendA, 58, 21, member.pantsColor);
    drawShoe(legR.endX, Math.min(-4, legR.endY));
  } else {
    const legL = drawBoneChain(-16, hipY, -0.05, 58, 0.03, 58, 21, member.pantsColor);
    drawShoe(legL.endX, -4);
    const legR = drawBoneChain(16, hipY, 0.05, 58, -0.03, 58, 21, member.pantsColor);
    drawShoe(legR.endX, -4);
  }

  // Spine pivot around hips -> subtle torso lean toward action or listener engagement
  const torsoTiltRad =
    pose === 'pointing'
      ? 0.06
      : pose === 'shocked'
      ? -0.08
      : pose === 'walking'
      ? 0.07
      : isSpeaker
      ? Math.sin(sceneElapsed * 3.4) * 0.03
      : localLook * 0.04;

  ctx.save();
  ctx.translate(0, hipY + (pose === 'sitting' ? 0 : breathY * 0.45));
  ctx.rotate(torsoTiltRad);

  const shoulderLocalY = -96;
  const torsoTopY = shoulderLocalY - 8;

  // Back arm bone chain
  const backUpperAng =
    pose === 'shocked'
      ? -2.35
      : pose === 'walking'
      ? -Math.sin(walkPhase) * 0.58 - 0.12
      : isSpeaker
      ? -0.22 - (isPlaying ? Math.sin(sceneElapsed * 3.2) * 0.1 : 0)
      : -0.18 - (isPlaying ? Math.sin(sceneElapsed * 1.9) * 0.04 : 0);
  const backForeBend = pose === 'shocked' ? 0.32 : isSpeaker ? 0.42 : 0.22;
  const backHand = drawBoneChain(-26, shoulderLocalY + 8, backUpperAng, 44, backForeBend, 42, 17, member.shirtColor);
  drawBallHand(backHand.endX, backHand.endY);

  // Torso body
  ctx.fillStyle = member.shirtColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = strokeW;
  ctx.beginPath();
  ctx.roundRect(-34, torsoTopY, 68, -torsoTopY + 8, 26);
  ctx.fill();
  ctx.stroke();

  // Collar
  ctx.fillStyle = member.skinColor;
  ctx.beginPath();
  ctx.arc(0, torsoTopY + 4, 15, 0, Math.PI);
  ctx.fill();
  ctx.stroke();

  // Scarf accessory
  if (member.accessory === 'scarf') {
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.roundRect(-32, torsoTopY - 6, 64, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(8, torsoTopY + 6, 18, 44, 8);
    ctx.fill();
    ctx.stroke();
  }

  // Front arm hierarchical bone chain (speaking dialogue beats vs calm listener)
  const gestureWave = isPlaying
    ? Math.sin(sceneElapsed * (isSpeaker ? 5.6 : 1.9)) * (isSpeaker ? 0.24 : 0.05)
    : 0;
  let frontUpperAng = 0.18 + gestureWave * 0.25;
  let frontForeBend = 0.24;

  if (pose === 'pointing') {
    const targetRad = (((placement.armAngleDeg ?? -14) - 90) * Math.PI) / 180;
    frontUpperAng = -targetRad;
    frontForeBend = 0.12 + gestureWave * 0.35;
  } else if (pose === 'shocked') {
    frontUpperAng = 2.25;
    frontForeBend = -0.35 + (isPlaying ? Math.sin(sceneElapsed * 16) * 0.08 : 0);
  } else if (pose === 'sitting') {
    frontUpperAng = 0.34;
    frontForeBend = 0.58 - gestureWave * 0.3;
  } else if (pose === 'walking') {
    frontUpperAng = Math.sin(walkPhase) * 0.58 + 0.1;
    frontForeBend = 0.35;
  } else if (isSpeaker) {
    // Expressive dialogue gesturing only for the talking character
    frontUpperAng = 0.32 + Math.sin(sceneElapsed * 4.2) * 0.14;
    frontForeBend = 1.05 + gestureWave * 1.1;
  } else {
    // Silent attentive listener posture
    frontUpperAng = 0.14;
    frontForeBend = 0.34 + (isPlaying ? Math.sin(sceneElapsed * 1.8) * 0.04 : 0);
  }

  const frontHand = drawBoneChain(26, shoulderLocalY + 8, frontUpperAng, 44, frontForeBend, 44, 17, member.shirtColor);
  drawBallHand(frontHand.endX, frontHand.endY);

  // Head child bone pivoted cleanly above neck
  const headR = 54;
  const headLocalY = shoulderLocalY - headR + 4 + (isPlaying ? Math.sin(sceneElapsed * 2.4) * 1.8 : 0);
  const headTurnShiftX = localLook * 3.6;
  const headNodRad =
    !isSpeaker && isPlaying
      ? Math.sin(sceneElapsed * 2.8) * 0.035 // Subtle listener nod
      : 0;
  const baseTiltDeg =
    placement.headTiltDeg ??
    (expr === 'shocked'
      ? -5
      : expr === 'sad'
      ? 6.5
      : isSpeaker
      ? localLook * 2.0 + Math.sin(sceneElapsed * 2.2) * 2.2
      : localLook * 3.4);
  const headTilt = (baseTiltDeg * Math.PI) / 180 + headNodRad;

  ctx.save();
  ctx.translate(headTurnShiftX, headLocalY);
  ctx.rotate(headTilt);

  drawHairBackAndCrown(ctx, member.hairStyle, member.hairColor, outline, headR, strokeW);

  ctx.fillStyle = member.skinColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = strokeW;
  ctx.beginPath();
  ctx.arc(0, 0, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
  ctx.lineWidth = Math.max(2.5, 4 * charScale);
  ctx.beginPath();
  ctx.arc(0, 0, headR - 9, Math.PI * 1.18, Math.PI * 1.46);
  ctx.stroke();
  ctx.restore();

  if (expr === 'laughing' || expr === 'shocked' || (isSpeaker && expr === 'talking')) {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-26 + headTurnShiftX * 0.35, 12, 10, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(30 + headTurnShiftX * 0.35, 12, 10, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Natural staggered blink offset per character X position so duo never blinks in robotic unison
  const blinkPhase = (sceneElapsed + Math.abs((placement.xPercent ?? 0) * 0.045)) % 3.5;
  const isBlinking = isPlaying && expr !== 'shocked' && blinkPhase > 3.33;

  const gazeDx = localLook * 3.8;
  const eyeLx = -11 + localLook * 2.2;
  const eyeRx = 22 + localLook * 2.2;
  ctx.fillStyle = outline;
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(2.6, 3.6 * charScale);

  if (isBlinking) {
    for (const ex of [eyeLx, eyeRx]) {
      ctx.beginPath();
      ctx.arc(ex, -4, 8.5, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
    }
  } else if (expr === 'shocked') {
    for (const ex of [eyeLx, eyeRx]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, -4, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = outline;
      ctx.beginPath();
      ctx.arc(ex + gazeDx * 0.85, -4, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (expr === 'laughing') {
    ctx.beginPath();
    ctx.arc(eyeLx, -1, 8.5, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(eyeRx, -1, 8.5, Math.PI, 0);
    ctx.stroke();
  } else {
    for (const ex of [eyeLx, eyeRx]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex + gazeDx * 0.25, -4, 8.5, 9.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = outline;
      ctx.beginPath();
      ctx.ellipse(ex + gazeDx * 0.72, -4, 4.9, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + gazeDx * 0.8 - 1.3, -6.8, 2.0, 0, Math.PI * 2);
      ctx.fill();

      if (expr === 'angry' || expr === 'pointing' || expr === 'sad') {
        ctx.strokeStyle = outline;
        ctx.beginPath();
        ctx.arc(ex + gazeDx * 0.25, -6, 8.5, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      }
    }
  }

  // Expressive eyebrows
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(2.4, 3.5 * charScale);
  if (expr === 'angry') {
    ctx.beginPath();
    ctx.moveTo(eyeLx - 10, -20);
    ctx.lineTo(eyeLx + 8, -13);
    ctx.moveTo(eyeRx + 9, -20);
    ctx.lineTo(eyeRx - 9, -13);
    ctx.stroke();
  } else if (expr === 'sad') {
    ctx.beginPath();
    ctx.moveTo(eyeLx - 10, -14);
    ctx.lineTo(eyeLx + 7, -21);
    ctx.moveTo(eyeRx + 9, -14);
    ctx.lineTo(eyeRx - 8, -21);
    ctx.stroke();
  } else if (expr === 'shocked') {
    ctx.beginPath();
    ctx.arc(eyeLx, -19, 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(eyeRx, -19, 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(eyeLx - 9, -17);
    ctx.lineTo(eyeLx + 7, -18);
    ctx.moveTo(eyeRx - 8, -18);
    ctx.lineTo(eyeRx + 8, -17);
    ctx.stroke();
  }

  if (member.accessory === 'glasses') {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(-24, -14, 24, 18, 5);
    ctx.roundRect(10, -14, 24, 18, 5);
    ctx.moveTo(0, -5);
    ctx.lineTo(10, -5);
    ctx.stroke();
  }

  // Phoneme-driven speaker mouth vs strictly closed attentive listener mouth
  ctx.strokeStyle = outline;
  ctx.lineWidth = Math.max(2.4, 3.4 * charScale);
  if (isSpeaker && amp > 0.12) {
    // 4-shape phoneme cadence synced to sceneElapsed + amplitude
    const phonemeStep = Math.floor(sceneElapsed * 9.5) % 4;
    if (phonemeStep === 0 && amp < 0.45) {
      // Narrow wide "eh/ee"
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(6, 20, 12, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (phonemeStep === 2) {
      // Rounded "oh/oo"
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(6, 21, 7.5, 6.5 + Math.min(5, amp * 7), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Open "ah/aa" with tongue
      const openH = 4.5 + Math.min(10.5, amp * 12);
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(6, 21, 10.5, openH, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(6, 21 + openH * 0.42, 4.8, 0, Math.PI);
      ctx.fill();
    }
  } else if (isSpeaker && expr === 'shocked') {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(6, 23, 8.5, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === 'shocked') {
    // Surprised silent listener gasp (tiny "o")
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(6, 22, 5.2, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === 'laughing') {
    if (isSpeaker) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(6, 17, 13, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Silent cheerful closed-mouth smile
      ctx.beginPath();
      ctx.arc(6, 16, 11, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
  } else if (expr === 'sad' || expr === 'angry') {
    ctx.beginPath();
    ctx.arc(6, 27, 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    // Neutral / listening closed mouth
    ctx.beginPath();
    ctx.arc(6, 18, 9.5, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  drawHairFront(ctx, member.hairStyle, member.hairColor, outline, headR, strokeW);

  if (member.accessory === 'headphones') {
    ctx.strokeStyle = '#0071E3';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, -4, headR + 4, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = outline;
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    ctx.ellipse(-headR + 2, 2, 11, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore(); // End head transform
  ctx.restore(); // End torso spine transform
  ctx.restore(); // End puppet transform
}

export function createDefaultVectorCast(
  protagonistName = 'Kai',
  avatarConfig?: AvatarConfig
): VectorCastMember[] {
  const heroName = protagonistName.trim() || 'Kai';
  return [
    {
      id: 'hero',
      name: heroName,
      role: 'hero',
      skinColor: avatarConfig?.skinColor || '#fde2c8',
      hairColor: avatarConfig?.hairColor || '#1e293b',
      hairStyle: avatarConfig?.hairStyle || 'shaggy',
      shirtColor: avatarConfig?.outfitPrimary || '#0071E3',
      pantsColor: '#1e293b',
      shoeColor: '#f43f5e',
      accessory: avatarConfig?.accessory || 'none',
      eyeStyle: avatarConfig?.eyeStyle || 'sharp',
      outlineColor: INK_COLOR,
    },
    {
      id: 'friend',
      name: 'Mina',
      role: 'friend',
      skinColor: '#f9d5b7',
      hairColor: '#7c2d12',
      hairStyle: 'ponytail',
      shirtColor: '#10b981',
      pantsColor: '#334155',
      shoeColor: '#f8fafc',
      accessory: 'glasses',
      eyeStyle: 'soft',
      outlineColor: INK_COLOR,
    },
    {
      id: 'authority',
      name: 'Doctor Vance',
      role: 'authority',
      skinColor: '#ecc5a8',
      hairColor: '#475569',
      hairStyle: 'swept',
      shirtColor: '#f8fafc',
      pantsColor: '#1e293b',
      shoeColor: '#0f172a',
      accessory: 'glasses',
      eyeStyle: 'determined',
      outlineColor: INK_COLOR,
    },
  ];
}

export function createSampleVectorPuppetScene(
  protagonistName = 'Kai',
  avatarConfig?: AvatarConfig
): { cast: VectorCastMember[]; rooms: VectorRoomAsset[]; scene: TimelineScene } {
  const cast = createDefaultVectorCast(protagonistName, avatarConfig);
  const roomSvg = generateSafeVectorRoomSvg(
    'exam-room',
    'Doctor Exam Room',
    'Bright storytime clinic room with eye chart and exam table'
  );
  const roomUrl = svgMarkupToDataUrl(roomSvg);
  const room: VectorRoomAsset = {
    id: 'exam-room',
    name: 'Doctor Exam Room',
    description: 'Clean flat-vector clinic room with eye chart',
    svgMarkup: roomSvg,
    dataUrl: roomUrl,
  };
  const propSvg = generateSafeVectorPropSvg('exam-table', 'Medical Exam Table');
  const scene: TimelineScene = {
    id: `scene-vector-sample-${Date.now()}`,
    chapterNumber: 1,
    actNumber: 1,
    chapterTitle: 'The Routine Checkup',
    narration:
      'You climb onto the crinkly paper exam table expecting a boring checkup—until the doctor drops his clipboard.',
    expression: 'shocked',
    backgroundPreset: 'suburban-street',
    backgroundUrl: roomUrl,
    spriteUrl: roomUrl,
    spriteOpenUrl: roomUrl,
    durationSec: 6.2,
    cameraMotion: 'zoom-in',
    cameraFraming: 'medium',
    characterX: -12,
    characterScale: 1,
    flipHorizontal: false,
    lipSync: true,
    cameraNote: 'Act I · Vector Puppet Medium Framing',
    mood: 'calm',
    transitionType: 'crossfade',
    propOrCallout: 'WAIT WHAT?!',
    sfxCue: 'whoosh',
    renderMode: 'vector-puppet',
    useVectorArt: true,
    locationId: room.id,
    vectorRoomSvg: roomSvg,
    vectorPropId: 'exam-table',
    vectorPropSvg: propSvg,
    vectorPlacements: [
      {
        castId: 'hero',
        pose: 'sitting',
        xPercent: -10,
        yOffsetPercent: -2,
        scale: 1,
        flip: false,
        talking: true,
        expression: 'shocked',
      },
      {
        castId: 'authority',
        pose: 'pointing',
        xPercent: 24,
        scale: 0.98,
        flip: true,
        talking: false,
        expression: 'shocked',
        armAngleDeg: -16,
      },
    ],
  };

  return { cast, rooms: [room], scene };
}
