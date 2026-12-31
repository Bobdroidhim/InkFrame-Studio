import { AvatarConfig, MouthShapeId } from '../types/studio';
import { HAND_DRAWN_STYLES } from './constants';

interface StrokeStyle {
  ink: string;
  width: number;
}

export interface AvatarRenderOptions {
  mouthOpen?: boolean;
  mouthShape?: MouthShapeId;
  blink?: boolean;
  breathPhase?: number;
  timeSec?: number;
  powerAura?: boolean;
}

function getStroke(cfg: AvatarConfig): StrokeStyle {
  const style =
    HAND_DRAWN_STYLES.find((s) => s.id === cfg.styleId) ?? HAND_DRAWN_STYLES[0];
  return { ink: style.inkColor, width: Math.max(4, style.strokeWidth * 0.88) };
}

function shadeColor(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

function drawGodAura(ctx: CanvasRenderingContext2D, st: StrokeStyle, timeSec: number) {
  ctx.save();
  const pulse = 1 + Math.sin(timeSec * 8.5) * 0.035;
  const wave = Math.sin(timeSec * 12) * 8;
  ctx.translate(256, 300);
  ctx.scale(pulse, pulse);
  ctx.translate(-256, -300);

  // Soft outer golden halo
  const halo = ctx.createRadialGradient(256, 260, 70, 256, 260, 240);
  halo.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
  halo.addColorStop(0.55, 'rgba(245, 158, 11, 0.25)');
  halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(256, 260, 240, 0, Math.PI * 2);
  ctx.fill();

  // Outer curved energy flame shell
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = Math.max(3.5, st.width - 1.5);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 34 + wave * 0.6);
  ctx.quadraticCurveTo(286, 112, 302, 126);
  ctx.quadraticCurveTo(342, 74, 376, 86 - wave * 0.4);
  ctx.quadraticCurveTo(366, 148, 366, 174);
  ctx.quadraticCurveTo(426, 148, 446, 174 + wave * 0.35);
  ctx.quadraticCurveTo(408, 224, 404, 248);
  ctx.quadraticCurveTo(466, 286, 464, 314);
  ctx.quadraticCurveTo(418, 346, 412, 362);
  ctx.quadraticCurveTo(458, 416, 444, 448);
  ctx.lineTo(424, 512);
  ctx.lineTo(88, 512);
  ctx.lineTo(68, 448);
  ctx.quadraticCurveTo(54, 416, 100, 362);
  ctx.quadraticCurveTo(94, 346, 48, 314);
  ctx.quadraticCurveTo(46, 286, 108, 248);
  ctx.quadraticCurveTo(104, 224, 66, 174 - wave * 0.35);
  ctx.quadraticCurveTo(86, 148, 146, 174);
  ctx.quadraticCurveTo(146, 148, 136, 86 + wave * 0.4);
  ctx.quadraticCurveTo(170, 74, 210, 126);
  ctx.quadraticCurveTo(226, 112, 256, 34 + wave * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner bright yellow plasma core
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(256, 74 - wave * 0.4);
  ctx.quadraticCurveTo(286, 140, 298, 154);
  ctx.quadraticCurveTo(334, 112, 354, 128);
  ctx.quadraticCurveTo(348, 180, 352, 200);
  ctx.quadraticCurveTo(400, 190, 412, 208);
  ctx.quadraticCurveTo(380, 254, 384, 272);
  ctx.quadraticCurveTo(426, 304, 418, 326);
  ctx.quadraticCurveTo(382, 362, 386, 382);
  ctx.lineTo(396, 512);
  ctx.lineTo(116, 512);
  ctx.lineTo(126, 382);
  ctx.quadraticCurveTo(130, 362, 94, 326);
  ctx.quadraticCurveTo(86, 304, 128, 272);
  ctx.quadraticCurveTo(132, 254, 100, 208);
  ctx.quadraticCurveTo(112, 190, 160, 200);
  ctx.quadraticCurveTo(164, 180, 158, 128);
  ctx.quadraticCurveTo(178, 112, 214, 154);
  ctx.quadraticCurveTo(226, 140, 256, 74 - wave * 0.4);
  ctx.closePath();
  ctx.fill();

  // Animated rising electric energy sparks
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const phase = (timeSec * 1.9 + i * 0.37) % 1;
    const sx = 98 + (i % 6) * 63 + Math.sin(timeSec * 6 + i * 2) * 14;
    const sy = 480 - phase * 390;
    const size = 6 + (i % 3) * 4;
    ctx.globalAlpha = 1 - phase;
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.moveTo(sx, sy - size);
    ctx.lineTo(sx + size * 0.45, sy);
    ctx.lineTo(sx, sy + size);
    ctx.lineTo(sx - size * 0.45, sy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBackHair(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  lift: number,
  sway: number,
  st: StrokeStyle
) {
  const darkHair = shadeColor(cfg.hairColor, 0.78);
  ctx.fillStyle = darkHair;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (cfg.hairStyle === 'ponytail') {
    ctx.beginPath();
    ctx.moveTo(312, 150);
    ctx.bezierCurveTo(385 + sway, 145 - lift, 424 + sway * 1.4, 215 - lift, 408 + sway * 1.8, 304 - lift);
    ctx.quadraticCurveTo(384 + sway, 278 - lift, 372 + sway, 286 - lift);
    ctx.quadraticCurveTo(378 + sway * 1.3, 326 - lift, 362 + sway, 340 - lift);
    ctx.bezierCurveTo(338, 280, 324, 232, 310, 198);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Hair tie ribbon
    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.ellipse(326, 166, 12, 18, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = darkHair;
  }

  ctx.beginPath();
  ctx.moveTo(154, 212);
  ctx.bezierCurveTo(136, 124 - lift, 186, 86 - lift, 256, 86 - lift);
  ctx.bezierCurveTo(326, 86 - lift, 376, 124 - lift, 358, 212);

  if (cfg.hairStyle === 'shaggy' || cfg.hairStyle === 'twinbangs') {
    ctx.quadraticCurveTo(376 + sway * 0.6, 266 - lift * 0.4, 362 + sway, 304 - lift * 0.4);
    ctx.quadraticCurveTo(342, 282, 336, 270);
    ctx.quadraticCurveTo(334, 304, 318, 320);
    ctx.quadraticCurveTo(256, 312, 194, 320);
    ctx.quadraticCurveTo(178, 304, 176, 270);
    ctx.quadraticCurveTo(170, 282, 150 + sway * 0.6, 304 - lift * 0.4);
    ctx.quadraticCurveTo(136 + sway * 0.5, 266 - lift * 0.4, 154, 212);
  } else if (cfg.hairStyle === 'spiky') {
    ctx.quadraticCurveTo(384, 206 - lift, 392 + sway * 0.4, 224 - lift);
    ctx.quadraticCurveTo(362, 236, 356, 244);
    ctx.quadraticCurveTo(376, 270 - lift * 0.5, 366, 288 - lift * 0.3);
    ctx.quadraticCurveTo(256, 278, 146, 288 - lift * 0.3);
    ctx.quadraticCurveTo(136, 270 - lift * 0.5, 156, 244);
    ctx.quadraticCurveTo(150, 236, 120 + sway * 0.4, 224 - lift);
    ctx.quadraticCurveTo(128, 206 - lift, 154, 212);
  } else {
    ctx.bezierCurveTo(364 + sway * 0.4, 264, 344, 288, 324, 294);
    ctx.lineTo(188, 294);
    ctx.bezierCurveTo(168, 288, 148 + sway * 0.4, 264, 154, 212);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawTorsoAndOutfit(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  breathY: number,
  sway: number,
  st: StrokeStyle
) {
  const shoulderLift =
    (cfg.expression === 'shocked'
      ? -14
      : cfg.expression === 'sad'
      ? 11
      : cfg.expression === 'angry'
      ? -6
      : 0) + breathY;

  const primaryShade = shadeColor(cfg.outfitPrimary, 0.78);
  const primaryLight = shadeColor(cfg.outfitPrimary, 1.15);
  const skinShade = shadeColor(cfg.skinColor, 0.85);

  // Neck with curved silhouette + chin cast shadow
  ctx.fillStyle = cfg.skinColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(222, 292);
  ctx.quadraticCurveTo(224, 336 + shoulderLift * 0.5, 216, 356 + shoulderLift);
  ctx.lineTo(296, 356 + shoulderLift);
  ctx.quadraticCurveTo(288, 336 + shoulderLift * 0.5, 290, 292);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Soft cel shadow right under chin
  ctx.fillStyle = skinShade;
  ctx.beginPath();
  ctx.moveTo(224, 298);
  ctx.quadraticCurveTo(256, 338, 288, 298);
  ctx.lineTo(288, 326);
  ctx.quadraticCurveTo(256, 344, 224, 326);
  ctx.closePath();
  ctx.fill();

  // Main curved torso silhouette
  ctx.fillStyle = cfg.outfitPrimary;
  ctx.beginPath();
  ctx.moveTo(106, 522);
  ctx.bezierCurveTo(108, 434 + shoulderLift, 118, 368 + shoulderLift, 166, 348 + shoulderLift);
  ctx.quadraticCurveTo(192, 338 + shoulderLift, 218, 334 + shoulderLift);
  ctx.lineTo(294, 334 + shoulderLift);
  ctx.quadraticCurveTo(320, 338 + shoulderLift, 346, 348 + shoulderLift);
  ctx.bezierCurveTo(394, 368 + shoulderLift, 404, 434 + shoulderLift, 406, 522);
  ctx.closePath();
  ctx.fill();

  // Subtle side cel-shading on sleeves/ribs for depth
  ctx.save();
  ctx.clip();
  ctx.fillStyle = primaryShade;
  ctx.beginPath();
  ctx.moveTo(96, 340 + shoulderLift);
  ctx.quadraticCurveTo(156, 398 + shoulderLift, 152, 526);
  ctx.lineTo(96, 526);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = primaryLight;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.moveTo(354, 346 + shoulderLift);
  ctx.quadraticCurveTo(396, 390 + shoulderLift, 402, 526);
  ctx.lineTo(372, 526);
  ctx.quadraticCurveTo(372, 412 + shoulderLift, 340, 358 + shoulderLift);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Outer ink stroke of torso
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width + 0.5;
  ctx.beginPath();
  ctx.moveTo(106, 522);
  ctx.bezierCurveTo(108, 434 + shoulderLift, 118, 368 + shoulderLift, 166, 348 + shoulderLift);
  ctx.quadraticCurveTo(192, 338 + shoulderLift, 218, 334 + shoulderLift);
  ctx.lineTo(294, 334 + shoulderLift);
  ctx.quadraticCurveTo(320, 338 + shoulderLift, 346, 348 + shoulderLift);
  ctx.bezierCurveTo(394, 368 + shoulderLift, 404, 434 + shoulderLift, 406, 522);
  ctx.stroke();

  if (cfg.outfitStyle === 'hoodie') {
    // Inner dark shirt V
    ctx.fillStyle = '#181a22';
    ctx.beginPath();
    ctx.moveTo(222, 336 + shoulderLift);
    ctx.lineTo(256, 398 + shoulderLift);
    ctx.lineTo(290, 336 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Layered soft hood collar folds
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(178, 342 + shoulderLift);
    ctx.bezierCurveTo(188, 386 + shoulderLift, 224, 392 + shoulderLift, 256, 398 + shoulderLift);
    ctx.bezierCurveTo(288, 392 + shoulderLift, 324, 386 + shoulderLift, 334, 342 + shoulderLift);
    ctx.quadraticCurveTo(346, 364 + shoulderLift, 340, 384 + shoulderLift);
    ctx.bezierCurveTo(298, 412 + shoulderLift, 214, 412 + shoulderLift, 172, 384 + shoulderLift);
    ctx.quadraticCurveTo(166, 364 + shoulderLift, 178, 342 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Zipper seam & accent drawstrings
    ctx.strokeStyle = cfg.outfitAccent;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(256, 398 + shoulderLift);
    ctx.lineTo(256, 520);
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(232, 378 + shoulderLift);
    ctx.quadraticCurveTo(222 + sway * 0.4, 416 + shoulderLift, 228 + sway * 0.6, 444 + shoulderLift);
    ctx.moveTo(280, 378 + shoulderLift);
    ctx.quadraticCurveTo(290 + sway * 0.4, 416 + shoulderLift, 284 + sway * 0.6, 444 + shoulderLift);
    ctx.stroke();

    // Metal aglets
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(228 + sway * 0.6, 446 + shoulderLift, 4, 0, Math.PI * 2);
    ctx.arc(284 + sway * 0.6, 446 + shoulderLift, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (cfg.outfitStyle === 'coat') {
    // Inner dark turtleneck undershirt
    ctx.fillStyle = '#181a22';
    ctx.beginPath();
    ctx.rect(222, 330 + shoulderLift, 68, 194);
    ctx.fill();
    ctx.stroke();

    // Wide sculpted trench coat lapels
    ctx.fillStyle = cfg.outfitPrimary;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(256 + dir * 36, 334 + shoulderLift);
      ctx.lineTo(256 + dir * 92, 352 + shoulderLift);
      ctx.lineTo(256 + dir * 74, 424 + shoulderLift);
      ctx.lineTo(256 + dir * 32, 412 + shoulderLift);
      ctx.lineTo(256 + dir * 24, 520);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = cfg.outfitAccent;
    ctx.lineWidth = 3.5;
    for (const y of [452, 488]) {
      for (const x of [214, 298]) {
        ctx.beginPath();
        ctx.arc(x, y + shoulderLift * 0.3, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  } else if (cfg.outfitStyle === 'blazer') {
    ctx.fillStyle = '#f8f5ef';
    ctx.beginPath();
    ctx.moveTo(222, 334 + shoulderLift);
    ctx.lineTo(256, 446 + shoulderLift);
    ctx.lineTo(290, 334 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tie
    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.moveTo(246, 344 + shoulderLift);
    ctx.lineTo(266, 344 + shoulderLift);
    ctx.lineTo(274, 422 + shoulderLift);
    ctx.lineTo(256, 446 + shoulderLift);
    ctx.lineTo(238, 422 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.beginPath();
    ctx.moveTo(190, 342 + shoulderLift);
    ctx.quadraticCurveTo(212, 408 + shoulderLift, 256, 492);
    ctx.moveTo(322, 342 + shoulderLift);
    ctx.quadraticCurveTo(300, 408 + shoulderLift, 256, 492);
    ctx.stroke();
  } else if (cfg.outfitStyle === 'jacket') {
    ctx.fillStyle = '#f1ede5';
    ctx.beginPath();
    ctx.rect(224, 334 + shoulderLift, 64, 188);
    ctx.fill();
    ctx.stroke();

    // Collar + accent racing stripes
    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.moveTo(132, 426 + shoulderLift);
    ctx.lineTo(182, 412 + shoulderLift);
    ctx.lineTo(182, 434 + shoulderLift);
    ctx.lineTo(128, 448 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(380, 426 + shoulderLift);
    ctx.lineTo(330, 412 + shoulderLift);
    ctx.lineTo(330, 434 + shoulderLift);
    ctx.lineTo(384, 448 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.beginPath();
    ctx.moveTo(220, 334 + shoulderLift);
    ctx.lineTo(220, 520);
    ctx.moveTo(292, 334 + shoulderLift);
    ctx.lineTo(292, 520);
    ctx.stroke();
  } else {
    // Minimalist ribbed turtleneck
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.roundRect(208, 314 + shoulderLift, 96, 52, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.rect(118, 428 + shoulderLift, 276, 18);
    ctx.fill();
    ctx.stroke();
  }

  // Organic curved arm / fabric fold lines
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = Math.max(3.5, st.width * 0.85);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(176, 408 + shoulderLift);
  ctx.quadraticCurveTo(168, 456 + shoulderLift, 164, 520);
  ctx.moveTo(336, 408 + shoulderLift);
  ctx.quadraticCurveTo(344, 456 + shoulderLift, 348, 520);
  ctx.stroke();

  // Flowing curved fabric fold creases near chest
  ctx.strokeStyle = primaryShade;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(186, 428 + shoulderLift);
  ctx.quadraticCurveTo(206, 440 + shoulderLift, 214, 424 + shoulderLift);
  ctx.moveTo(324, 434 + shoulderLift);
  ctx.quadraticCurveTo(306, 446 + shoulderLift, 298, 430 + shoulderLift);
  ctx.stroke();

  // Flowing scarf accessory with animated sway
  if (cfg.accessory === 'scarf') {
    const scarfShade = shadeColor(cfg.accessoryColor, 0.78);
    ctx.fillStyle = cfg.accessoryColor;
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.lineJoin = 'round';

    // Trailing swaying tail
    ctx.beginPath();
    ctx.moveTo(286, 366 + shoulderLift);
    ctx.bezierCurveTo(328, 378 + shoulderLift, 348 + sway, 436, 366 + sway * 1.6, 496);
    ctx.quadraticCurveTo(340 + sway * 1.2, 488, 326 + sway * 1.1, 484);
    ctx.quadraticCurveTo(314 + sway, 502, 298 + sway * 0.9, 508);
    ctx.bezierCurveTo(294 + sway * 0.5, 458, 286, 420 + shoulderLift, 276, 396 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Scarf shadow under fold
    ctx.fillStyle = scarfShade;
    ctx.beginPath();
    ctx.moveTo(284, 372 + shoulderLift);
    ctx.quadraticCurveTo(318, 384 + shoulderLift, 324, 412 + shoulderLift);
    ctx.quadraticCurveTo(300, 408 + shoulderLift, 278, 396 + shoulderLift);
    ctx.closePath();
    ctx.fill();

    // Main wrapped neck loop
    ctx.fillStyle = cfg.accessoryColor;
    ctx.beginPath();
    ctx.moveTo(176, 336 + shoulderLift);
    ctx.bezierCurveTo(222, 358 + shoulderLift, 290, 358 + shoulderLift, 336, 336 + shoulderLift);
    ctx.quadraticCurveTo(348, 364 + shoulderLift, 336, 390 + shoulderLift);
    ctx.bezierCurveTo(290, 414 + shoulderLift, 222, 414 + shoulderLift, 176, 390 + shoulderLift);
    ctx.quadraticCurveTo(164, 364 + shoulderLift, 176, 336 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawHead(ctx: CanvasRenderingContext2D, cfg: AvatarConfig, st: StrokeStyle) {
  const skinShade = shadeColor(cfg.skinColor, 0.87);
  ctx.fillStyle = cfg.skinColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';

  // Ears with subtle inner contour
  for (const side of [-1, 1]) {
    const ex = 256 + side * 90;
    ctx.fillStyle = cfg.skinColor;
    ctx.beginPath();
    ctx.ellipse(ex, 218, 16, 26, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = skinShade;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex - side * 2, 218, 7, side === -1 ? 0.8 : 2.3, side === -1 ? 2.4 : 4.0);
    ctx.stroke();
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
  }

  // Smooth tapered anime-storytime jawline via Bezier curves
  ctx.fillStyle = cfg.skinColor;
  ctx.beginPath();
  ctx.moveTo(169, 186);
  ctx.bezierCurveTo(166, 114, 206, 102, 256, 102);
  ctx.bezierCurveTo(306, 102, 346, 114, 343, 186);
  ctx.bezierCurveTo(342, 232, 334, 258, 314, 282);
  ctx.quadraticCurveTo(286, 314, 256, 322);
  ctx.quadraticCurveTo(226, 314, 198, 282);
  ctx.bezierCurveTo(178, 258, 170, 232, 169, 186);
  ctx.closePath();
  ctx.fill();

  // Subtle soft cheek warmth + forehead hair shadow
  ctx.save();
  ctx.clip();
  ctx.fillStyle = skinShade;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(155, 100);
  ctx.lineTo(355, 100);
  ctx.lineTo(355, 182);
  ctx.quadraticCurveTo(300, 170, 256, 194);
  ctx.quadraticCurveTo(212, 170, 155, 182);
  ctx.closePath();
  ctx.fill();

  // Subtle blush hints on softer moods
  if (cfg.expression !== 'angry' && cfg.expression !== 'god-mode') {
    ctx.fillStyle = '#e58787';
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.ellipse(202, 248, 18, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(310, 248, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Crisp face outline
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width + 0.5;
  ctx.beginPath();
  ctx.moveTo(169, 186);
  ctx.bezierCurveTo(166, 114, 206, 102, 256, 102);
  ctx.bezierCurveTo(306, 102, 346, 114, 343, 186);
  ctx.bezierCurveTo(342, 232, 334, 258, 314, 282);
  ctx.quadraticCurveTo(286, 314, 256, 322);
  ctx.quadraticCurveTo(226, 314, 198, 282);
  ctx.bezierCurveTo(178, 258, 170, 232, 169, 186);
  ctx.closePath();
  ctx.stroke();
}

function resolveMouthShape(cfg: AvatarConfig, options?: AvatarRenderOptions): MouthShapeId {
  if (options?.mouthShape) return options.mouthShape;
  if (options?.mouthOpen === true) {
    if (cfg.expression === 'shocked') return 'shocked-o';
    if (cfg.expression === 'angry') return 'grit-teeth';
    return 'wide-talk';
  }
  if (options?.mouthOpen === false) {
    return cfg.expression === 'angry' ? 'grit-teeth' : 'closed';
  }
  // Static pose default
  if (cfg.expression === 'shocked') return 'shocked-o';
  if (cfg.expression === 'angry') return 'grit-teeth';
  if (cfg.expression === 'talking') return 'wide-talk';
  return 'closed';
}

function drawMouth(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  shape: MouthShapeId,
  st: StrokeStyle
) {
  ctx.lineWidth = Math.max(3.8, st.width - 1.2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = st.ink;

  if (shape === 'shocked-o') {
    ctx.fillStyle = '#5a1622';
    ctx.beginPath();
    ctx.ellipse(256, 282, 19, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Upper teeth + tongue
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(243, 261, 26, 8, 2);
    ctx.fill();
    ctx.fillStyle = '#e06c7a';
    ctx.beginPath();
    ctx.ellipse(256, 294, 12, 8, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (shape === 'grit-teeth') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(226, 272);
    ctx.quadraticCurveTo(256, 268, 286, 272);
    ctx.lineTo(282, 294);
    ctx.quadraticCurveTo(256, 297, 230, 294);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(229, 283);
    ctx.lineTo(283, 283);
    // Vertical tooth separators
    for (const tx of [243, 256, 269]) {
      ctx.moveTo(tx, 272);
      ctx.lineTo(tx, 294);
    }
    ctx.stroke();
    return;
  }

  if (shape === 'wide-talk') {
    ctx.fillStyle = '#5c1824';
    ctx.beginPath();
    ctx.moveTo(228, 268);
    ctx.quadraticCurveTo(256, 264, 284, 268);
    ctx.bezierCurveTo(284, 296, 272, 304, 256, 304);
    ctx.bezierCurveTo(240, 304, 228, 296, 228, 268);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Teeth row + tongue
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(233, 269, 46, 8, 2);
    ctx.fill();

    ctx.fillStyle = '#e56f80';
    ctx.beginPath();
    ctx.ellipse(256, 293, 15, 8.5, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (shape === 'half-open') {
    ctx.fillStyle = '#5c1824';
    ctx.beginPath();
    ctx.moveTo(234, 274);
    ctx.quadraticCurveTo(256, 270, 278, 274);
    ctx.quadraticCurveTo(274, 292, 256, 292);
    ctx.quadraticCurveTo(238, 292, 234, 274);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e06c7a';
    ctx.beginPath();
    ctx.ellipse(256, 286, 11, 5.5, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    return;
  }

  // 'closed' — expressive curve tailored to current emotion
  ctx.beginPath();
  if (cfg.expression === 'sad') {
    ctx.moveTo(234, 286);
    ctx.quadraticCurveTo(256, 271, 278, 286);
  } else if (cfg.expression === 'pointing') {
    ctx.moveTo(236, 278);
    ctx.quadraticCurveTo(260, 286, 284, 268);
  } else if (cfg.expression === 'god-mode') {
    ctx.moveTo(234, 279);
    ctx.quadraticCurveTo(256, 275, 278, 273);
  } else {
    ctx.moveTo(238, 276);
    ctx.quadraticCurveTo(256, 285, 274, 276);
  }
  ctx.stroke();
}

function drawFaceFeatures(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  st: StrokeStyle,
  options?: AvatarRenderOptions
) {
  const isGod = cfg.expression === 'god-mode' || Boolean(options?.powerAura);
  const eyeY = 216;
  const leftEyeX = 215;
  const rightEyeX = 297;
  const isBlink = Boolean(options?.blink) && cfg.expression !== 'shocked';

  const drawEye = (cx: number, isLeft: boolean) => {
    const h =
      cfg.expression === 'shocked'
        ? 30
        : cfg.expression === 'sad'
        ? 19
        : cfg.eyeStyle === 'soft'
        ? 25
        : cfg.eyeStyle === 'tired'
        ? 16
        : 22;

    if (isBlink) {
      ctx.strokeStyle = st.ink;
      ctx.lineWidth = st.width + 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 23, eyeY + 2);
      ctx.quadraticCurveTo(cx, eyeY + 9, cx + 23, eyeY + 2);
      ctx.stroke();
      return;
    }

    if (isGod) {
      // Glowing gold eyes with soft outer halo
      ctx.save();
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = st.ink;
      ctx.lineWidth = Math.max(3.5, st.width - 1.2);
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(cx - 26, eyeY - 11);
        ctx.quadraticCurveTo(cx, eyeY - 6, cx + 23, eyeY - 1);
        ctx.lineTo(cx + 17, eyeY + 12);
        ctx.quadraticCurveTo(cx - 4, eyeY + 14, cx - 22, eyeY + 10);
      } else {
        ctx.moveTo(cx + 26, eyeY - 11);
        ctx.quadraticCurveTo(cx, eyeY - 6, cx - 23, eyeY - 1);
        ctx.lineTo(cx - 17, eyeY + 12);
        ctx.quadraticCurveTo(cx + 4, eyeY + 14, cx + 22, eyeY + 10);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Crisp sclera
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = Math.max(3.5, st.width - 1.5);
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, 23, h / 1.12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clipped iris gradient + pupil + dual highlights
    ctx.save();
    ctx.clip();
    const pupilY = eyeY + (cfg.expression === 'sad' ? 4 : 1);
    const irisR = cfg.expression === 'shocked' ? 6.5 : 13.5;

    const irisGrad = ctx.createLinearGradient(cx, pupilY - irisR, cx, pupilY + irisR);
    irisGrad.addColorStop(0, shadeColor(cfg.eyeColor, 0.55));
    irisGrad.addColorStop(0.6, cfg.eyeColor);
    irisGrad.addColorStop(1, shadeColor(cfg.eyeColor, 1.35));
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(cx, pupilY, irisR * 0.92, irisR, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = st.ink;
    ctx.beginPath();
    ctx.arc(cx, pupilY, cfg.expression === 'shocked' ? 3 : 6, 0, Math.PI * 2);
    ctx.fill();

    // Crisp twin catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 6, pupilY - 5, cfg.expression === 'shocked' ? 2.5 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    if (cfg.expression !== 'shocked') {
      ctx.beginPath();
      ctx.arc(cx + 5, pupilY + 6, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Lower delicate eyelid line
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = Math.max(3, st.width - 2.2);
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, 23, h / 1.12, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();

    // Bold tapered upper eyelash arc
    ctx.lineWidth = st.width + 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(
      cx - 25,
      eyeY - h * 0.52 + (cfg.expression === 'angry' ? (isLeft ? -3 : 4) : 0)
    );
    ctx.quadraticCurveTo(
      cx,
      eyeY - h * 1.12,
      cx + 25,
      eyeY - h * 0.52 + (cfg.expression === 'angry' ? (isLeft ? 4 : -3) : 0)
    );
    ctx.stroke();
  };

  drawEye(leftEyeX, true);
  drawEye(rightEyeX, false);

  // Expressive dynamic eyebrows
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width + 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (cfg.expression === 'angry' || isGod) {
    ctx.moveTo(186, 170);
    ctx.quadraticCurveTo(214, 180, 241, 192);
    ctx.moveTo(326, 170);
    ctx.quadraticCurveTo(298, 180, 271, 192);
  } else if (cfg.expression === 'shocked') {
    ctx.moveTo(185, 168);
    ctx.quadraticCurveTo(214, 148, 239, 166);
    ctx.moveTo(273, 166);
    ctx.quadraticCurveTo(298, 148, 327, 168);
  } else if (cfg.expression === 'sad') {
    ctx.moveTo(190, 192);
    ctx.quadraticCurveTo(214, 182, 238, 172);
    ctx.moveTo(322, 192);
    ctx.quadraticCurveTo(298, 182, 274, 172);
  } else if (cfg.expression === 'pointing') {
    ctx.moveTo(188, 180);
    ctx.quadraticCurveTo(214, 182, 238, 186);
    ctx.moveTo(274, 184);
    ctx.quadraticCurveTo(300, 174, 326, 166);
  } else if (cfg.expression === 'talking') {
    ctx.moveTo(188, 178);
    ctx.quadraticCurveTo(214, 166, 238, 178);
    ctx.moveTo(274, 178);
    ctx.quadraticCurveTo(298, 166, 324, 178);
  } else {
    ctx.moveTo(190, 182);
    ctx.quadraticCurveTo(214, 178, 238, 182);
    ctx.moveTo(274, 182);
    ctx.quadraticCurveTo(298, 178, 322, 182);
  }
  ctx.stroke();

  // Minimal clean anime-storytime nose
  ctx.lineWidth = Math.max(3.2, st.width - 1.8);
  ctx.beginPath();
  ctx.moveTo(256, 234);
  ctx.quadraticCurveTo(248, 249, 258, 253);
  ctx.stroke();

  // 5-shape animated mouth
  const shape = resolveMouthShape(cfg, options);
  drawMouth(ctx, cfg, shape, st);

  // Cheek bandage
  if (cfg.accessory === 'bandage') {
    ctx.save();
    ctx.translate(306, 256);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#f3e5cc';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-20, -9, 40, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d9c3a3';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }

  // Rectangular glasses
  if (cfg.accessory === 'glasses') {
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 4.5;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(182, 193, 64, 44, 9);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(266, 193, 64, 44, 9);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(246, 214);
    ctx.lineTo(266, 214);
    ctx.moveTo(166, 208);
    ctx.lineTo(182, 212);
    ctx.moveTo(330, 212);
    ctx.lineTo(346, 208);
    ctx.stroke();
  }

  // Dramatic sweat drop for shocked
  if (cfg.expression === 'shocked') {
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(332, 134);
    ctx.bezierCurveTo(356, 168, 348, 196, 332, 198);
    ctx.bezierCurveTo(316, 196, 308, 168, 332, 134);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(327, 174, 3.5, 7, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Anger cross-vein mark
  if (cfg.expression === 'angry') {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(304, 130);
    ctx.quadraticCurveTo(318, 146, 304, 158);
    ctx.moveTo(336, 130);
    ctx.quadraticCurveTo(322, 146, 336, 158);
    ctx.moveTo(308, 126);
    ctx.quadraticCurveTo(320, 138, 332, 126);
    ctx.moveTo(308, 162);
    ctx.quadraticCurveTo(320, 150, 332, 162);
    ctx.stroke();
  }
}

function drawFrontHair(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  lift: number,
  sway: number,
  st: StrokeStyle
) {
  ctx.fillStyle = cfg.hairColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  if (cfg.hairStyle === 'spiky') {
    ctx.moveTo(150, 192);
    ctx.quadraticCurveTo(132, 148 - lift, 136, 138 - lift);
    ctx.quadraticCurveTo(164, 146 - lift, 174, 148 - lift);
    ctx.quadraticCurveTo(176, 98 - lift, 188, 86 - lift);
    ctx.quadraticCurveTo(212, 108 - lift, 224, 120 - lift);
    ctx.quadraticCurveTo(244, 72 - lift, 256, 64 - lift);
    ctx.quadraticCurveTo(276, 94 - lift, 286, 118 - lift);
    ctx.quadraticCurveTo(314, 92 - lift, 330, 82 - lift);
    ctx.quadraticCurveTo(336, 122 - lift, 338, 144 - lift);
    ctx.quadraticCurveTo(366, 138 - lift, 376, 140 - lift);
    ctx.quadraticCurveTo(372, 172 - lift, 360, 192);
    ctx.quadraticCurveTo(336, 178, 328, 176);
    ctx.quadraticCurveTo(324, 200, 314, 212);
    ctx.quadraticCurveTo(300, 184, 288, 168);
    ctx.quadraticCurveTo(274, 196, 260, 216);
    ctx.quadraticCurveTo(244, 184, 234, 168);
    ctx.quadraticCurveTo(216, 194, 202, 208);
    ctx.quadraticCurveTo(188, 184, 178, 176);
    ctx.quadraticCurveTo(164, 184, 150, 192);
  } else if (cfg.hairStyle === 'curtains') {
    ctx.moveTo(150, 214);
    ctx.bezierCurveTo(148, 100 - lift, 200, 84 - lift, 256, 84 - lift);
    ctx.bezierCurveTo(312, 84 - lift, 364, 100 - lift, 362, 214);
    ctx.quadraticCurveTo(340 + sway * 0.4, 224, 324 + sway * 0.4, 220);
    ctx.bezierCurveTo(310, 172, 286, 144, 256, 132);
    ctx.bezierCurveTo(226, 144, 202, 172, 188 + sway * 0.4, 220);
    ctx.quadraticCurveTo(172 + sway * 0.4, 224, 150, 214);
  } else if (cfg.hairStyle === 'swept') {
    ctx.moveTo(152, 204);
    ctx.bezierCurveTo(146, 98 - lift, 206, 80 - lift, 264, 80 - lift);
    ctx.bezierCurveTo(324, 80 - lift, 368, 102 - lift, 362, 202);
    ctx.quadraticCurveTo(346, 180, 332, 174);
    ctx.bezierCurveTo(286, 194, 232, 174, 198, 158);
    ctx.quadraticCurveTo(188, 194, 178 + sway * 0.5, 216);
    ctx.quadraticCurveTo(162, 212, 152, 204);
  } else if (cfg.hairStyle === 'twinbangs') {
    ctx.moveTo(150, 216);
    ctx.bezierCurveTo(146, 92 - lift, 202, 80 - lift, 256, 80 - lift);
    ctx.bezierCurveTo(310, 80 - lift, 366, 92 - lift, 362, 216);
    ctx.quadraticCurveTo(352 + sway, 264, 342 + sway, 280);
    ctx.quadraticCurveTo(332, 240, 322, 212);
    ctx.quadraticCurveTo(312, 186, 300, 172);
    ctx.quadraticCurveTo(288, 188, 276, 200);
    ctx.quadraticCurveTo(266, 178, 256, 166);
    ctx.quadraticCurveTo(246, 178, 236, 200);
    ctx.quadraticCurveTo(224, 188, 212, 172);
    ctx.quadraticCurveTo(200, 186, 190, 212);
    ctx.quadraticCurveTo(180, 240, 170 + sway, 280);
    ctx.quadraticCurveTo(160 + sway, 264, 150, 216);
  } else {
    // Messy Shaggy — layered organic locks
    ctx.moveTo(148, 206);
    ctx.bezierCurveTo(144, 96 - lift, 202, 80 - lift, 256, 80 - lift);
    ctx.bezierCurveTo(310, 80 - lift, 368, 96 - lift, 364, 206);
    ctx.quadraticCurveTo(348 + sway * 0.4, 194, 338, 188);
    ctx.quadraticCurveTo(334 + sway * 0.5, 212, 324 + sway * 0.4, 222);
    ctx.quadraticCurveTo(308, 188, 296, 166);
    ctx.quadraticCurveTo(282 + sway * 0.3, 196, 272 + sway * 0.3, 212);
    ctx.quadraticCurveTo(258, 182, 246, 164);
    ctx.quadraticCurveTo(234 + sway * 0.3, 196, 222 + sway * 0.3, 214);
    ctx.quadraticCurveTo(206, 186, 192, 168);
    ctx.quadraticCurveTo(184 + sway * 0.4, 200, 172 + sway * 0.4, 218);
    ctx.quadraticCurveTo(160, 206, 148, 206);
  }
  ctx.closePath();
  ctx.fill();

  // Cel-shaded anime hair highlight ribbon clipped inside front hair
  ctx.save();
  ctx.clip();
  ctx.fillStyle = shadeColor(cfg.hairColor, 1.48);
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  ctx.moveTo(166, 142 - lift * 0.7);
  ctx.quadraticCurveTo(256, 114 - lift * 0.7, 348, 144 - lift * 0.7);
  ctx.quadraticCurveTo(256, 132 - lift * 0.7, 166, 158 - lift * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Final crisp ink outline on front hair
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.stroke();

  // Over-ear headphones accessory
  if (cfg.accessory === 'headphones') {
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(256, 194, 108, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = cfg.accessoryColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(256, 194, 108, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();

    ctx.fillStyle = cfg.accessoryColor;
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.beginPath();
    ctx.roundRect(134, 190, 32, 62, 12);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(346, 190, 32, 62, 12);
    ctx.fill();
    ctx.stroke();
  }
}

function drawActionHand(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  breathY: number,
  st: StrokeStyle
) {
  if (cfg.expression === 'pointing') {
    ctx.save();
    ctx.translate(0, breathY);
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.lineJoin = 'round';
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(352, 418);
    ctx.quadraticCurveTo(400, 396, 444, 372);
    ctx.lineTo(462, 424);
    ctx.quadraticCurveTo(410, 452, 362, 476);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.skinColor;
    ctx.beginPath();
    ctx.moveTo(418, 374);
    ctx.lineTo(478, 336);
    ctx.quadraticCurveTo(494, 332, 492, 348);
    ctx.lineTo(456, 378);
    ctx.quadraticCurveTo(476, 386, 468, 408);
    ctx.quadraticCurveTo(452, 424, 426, 418);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (cfg.expression === 'talking') {
    ctx.save();
    ctx.translate(0, breathY * 1.2);
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.lineJoin = 'round';
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(132, 446);
    ctx.quadraticCurveTo(116, 406, 106, 368);
    ctx.lineTo(148, 358);
    ctx.quadraticCurveTo(164, 398, 176, 434);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.skinColor;
    ctx.beginPath();
    ctx.moveTo(108, 368);
    ctx.lineTo(94, 334);
    ctx.quadraticCurveTo(96, 322, 108, 326);
    ctx.lineTo(120, 348);
    ctx.lineTo(124, 320);
    ctx.quadraticCurveTo(134, 314, 140, 326);
    ctx.lineTo(142, 350);
    ctx.lineTo(152, 338);
    ctx.quadraticCurveTo(162, 338, 158, 352);
    ctx.lineTo(146, 378);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws the character directly into any target canvas context centered at (centerX, bottomY)
 * scaled to drawH pixels tall. Used for live 60fps stage preview & video export.
 */
export function drawAvatarVectorLayer(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  centerX: number,
  bottomY: number,
  drawH: number,
  options?: AvatarRenderOptions
): void {
  const st = getStroke(cfg);
  const timeSec = options?.timeSec ?? 0;
  const breathPhase = options?.breathPhase ?? 0;
  const breathY = Math.sin(breathPhase) * 4.5;
  const sway = Math.sin(timeSec * 2.1) * 5.5;
  const isGod = cfg.expression === 'god-mode' || Boolean(options?.powerAura);
  const hairLift = isGod ? 16 : cfg.expression === 'shocked' ? 8 : 0;

  ctx.save();
  ctx.translate(centerX, bottomY);
  const scale = drawH / 512;
  ctx.scale(scale, scale);
  if (cfg.flipHorizontal) {
    ctx.scale(-1, 1);
  }
  ctx.translate(-256, -512);

  if (isGod) {
    drawGodAura(ctx, st, timeSec);
  }

  drawBackHair(ctx, cfg, hairLift, sway, st);
  drawTorsoAndOutfit(ctx, cfg, breathY, sway, st);
  ctx.save();
  ctx.translate(0, breathY * 0.55);
  drawHead(ctx, cfg, st);
  drawFaceFeatures(ctx, cfg, st, options);
  drawFrontHair(ctx, cfg, hairLift, sway, st);
  ctx.restore();
  drawActionHand(ctx, cfg, breathY, st);

  ctx.restore();
}

export function renderAvatarToCanvas(
  canvas: HTMLCanvasElement,
  cfg: AvatarConfig,
  size = 512,
  options?: AvatarRenderOptions
): void {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);

  if (cfg.backgroundMode === 'chroma') {
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, size, size);
  } else if (cfg.backgroundMode === 'dark-sky') {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#0a0f24');
    grad.addColorStop(1, '#1b2442');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#f8eb9c';
    const stars = [
      [62, 74, 3],
      [142, 50, 2.5],
      [396, 68, 3],
      [444, 128, 2],
      [88, 166, 2],
      [360, 118, 2],
      [212, 42, 2.5],
      [464, 210, 2.5],
    ];
    for (const [sx, sy, sr] of stars) {
      ctx.beginPath();
      ctx.arc((sx / 512) * size, (sy / 512) * size, (sr / 512) * size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawAvatarVectorLayer(ctx, cfg, size / 2, size, size, options);
}

export function exportAvatarDataUrl(
  cfg: AvatarConfig,
  size = 1024,
  options?: AvatarRenderOptions
): string {
  const canvas = document.createElement('canvas');
  renderAvatarToCanvas(canvas, cfg, size, options);
  return canvas.toDataURL('image/png');
}
