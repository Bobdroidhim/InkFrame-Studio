import { AvatarConfig } from '../types/studio';
import { HAND_DRAWN_STYLES } from './constants';

interface StrokeStyle {
  ink: string;
  width: number;
}

function getStroke(cfg: AvatarConfig): StrokeStyle {
  const style =
    HAND_DRAWN_STYLES.find((s) => s.id === cfg.styleId) ?? HAND_DRAWN_STYLES[0];
  return { ink: style.inkColor, width: style.strokeWidth };
}

function drawGodAura(ctx: CanvasRenderingContext2D, st: StrokeStyle) {
  ctx.save();
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = Math.max(4, st.width - 1);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 48);
  ctx.lineTo(298, 130);
  ctx.lineTo(368, 92);
  ctx.lineTo(360, 178);
  ctx.lineTo(438, 170);
  ctx.lineTo(395, 248);
  ctx.lineTo(458, 300);
  ctx.lineTo(400, 344);
  ctx.lineTo(445, 424);
  ctx.lineTo(396, 456);
  ctx.lineTo(426, 512);
  ctx.lineTo(86, 512);
  ctx.lineTo(116, 456);
  ctx.lineTo(68, 424);
  ctx.lineTo(112, 344);
  ctx.lineTo(54, 300);
  ctx.lineTo(118, 248);
  ctx.lineTo(74, 170);
  ctx.lineTo(152, 178);
  ctx.lineTo(144, 92);
  ctx.lineTo(214, 130);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(256, 86);
  ctx.lineTo(288, 152);
  ctx.lineTo(346, 128);
  ctx.lineTo(344, 200);
  ctx.lineTo(404, 198);
  ctx.lineTo(372, 260);
  ctx.lineTo(418, 304);
  ctx.lineTo(376, 342);
  ctx.lineTo(402, 412);
  ctx.lineTo(376, 512);
  ctx.lineTo(136, 512);
  ctx.lineTo(110, 412);
  ctx.lineTo(136, 342);
  ctx.lineTo(94, 304);
  ctx.lineTo(140, 260);
  ctx.lineTo(108, 198);
  ctx.lineTo(168, 200);
  ctx.lineTo(166, 128);
  ctx.lineTo(224, 152);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBackHair(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  lift: number,
  st: StrokeStyle
) {
  ctx.fillStyle = cfg.hairColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';

  if (cfg.hairStyle === 'ponytail') {
    ctx.beginPath();
    ctx.moveTo(318, 156);
    ctx.quadraticCurveTo(395, 165 - lift, 404, 292 - lift);
    ctx.lineTo(378, 272 - lift);
    ctx.lineTo(366, 326 - lift);
    ctx.quadraticCurveTo(334, 250, 316, 196);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(256, 194, 102, Math.PI * 0.85, Math.PI * 2.15);
  if (cfg.hairStyle === 'shaggy' || cfg.hairStyle === 'twinbangs') {
    ctx.lineTo(368, 292 - lift);
    ctx.lineTo(336, 264);
    ctx.lineTo(324, 310);
    ctx.lineTo(188, 310);
    ctx.lineTo(176, 264);
    ctx.lineTo(144, 292 - lift);
  } else if (cfg.hairStyle === 'spiky') {
    ctx.lineTo(382, 224 - lift);
    ctx.lineTo(352, 240);
    ctx.lineTo(370, 278 - lift);
    ctx.lineTo(142, 278 - lift);
    ctx.lineTo(160, 240);
    ctx.lineTo(130, 224 - lift);
  } else {
    ctx.lineTo(356, 268);
    ctx.lineTo(156, 268);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawTorsoAndOutfit(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  st: StrokeStyle
) {
  const shoulderLift =
    cfg.expression === 'shocked'
      ? -14
      : cfg.expression === 'sad'
      ? 12
      : cfg.expression === 'angry'
      ? -6
      : 0;

  ctx.fillStyle = cfg.skinColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.rect(224, 292, 64, 62);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = cfg.outfitPrimary;
  ctx.beginPath();
  ctx.moveTo(116, 518);
  ctx.lineTo(126, 408 + shoulderLift);
  ctx.quadraticCurveTo(136, 350 + shoulderLift, 196, 336 + shoulderLift);
  ctx.lineTo(316, 336 + shoulderLift);
  ctx.quadraticCurveTo(376, 350 + shoulderLift, 386, 408 + shoulderLift);
  ctx.lineTo(396, 518);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (cfg.outfitStyle === 'hoodie') {
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(188, 342 + shoulderLift);
    ctx.quadraticCurveTo(256, 388 + shoulderLift, 324, 342 + shoulderLift);
    ctx.lineTo(342, 376 + shoulderLift);
    ctx.quadraticCurveTo(256, 412 + shoulderLift, 170, 376 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#181a20';
    ctx.beginPath();
    ctx.moveTo(222, 336 + shoulderLift);
    ctx.lineTo(256, 396 + shoulderLift);
    ctx.lineTo(290, 336 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = cfg.outfitAccent;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256, 396 + shoulderLift);
    ctx.lineTo(256, 518);
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(234, 368 + shoulderLift);
    ctx.lineTo(228, 434 + shoulderLift);
    ctx.moveTo(278, 368 + shoulderLift);
    ctx.lineTo(284, 434 + shoulderLift);
    ctx.stroke();
  } else if (cfg.outfitStyle === 'coat') {
    ctx.fillStyle = '#1a1d24';
    ctx.beginPath();
    ctx.rect(222, 330 + shoulderLift, 68, 188);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(196, 334 + shoulderLift);
    ctx.lineTo(232, 424 + shoulderLift);
    ctx.lineTo(186, 434 + shoulderLift);
    ctx.lineTo(166, 354 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(316, 334 + shoulderLift);
    ctx.lineTo(280, 424 + shoulderLift);
    ctx.lineTo(326, 434 + shoulderLift);
    ctx.lineTo(346, 354 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.outfitAccent;
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 4;
    for (const y of [456, 492]) {
      ctx.beginPath();
      ctx.arc(216, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(296, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (cfg.outfitStyle === 'blazer') {
    ctx.fillStyle = '#f3f1eb';
    ctx.beginPath();
    ctx.moveTo(222, 334 + shoulderLift);
    ctx.lineTo(256, 444 + shoulderLift);
    ctx.lineTo(290, 334 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.moveTo(246, 344 + shoulderLift);
    ctx.lineTo(266, 344 + shoulderLift);
    ctx.lineTo(274, 422 + shoulderLift);
    ctx.lineTo(256, 444 + shoulderLift);
    ctx.lineTo(238, 422 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = st.ink;
    ctx.lineWidth = Math.max(4, st.width - 1);
    ctx.beginPath();
    ctx.moveTo(192, 340 + shoulderLift);
    ctx.lineTo(232, 432 + shoulderLift);
    ctx.lineTo(212, 422 + shoulderLift);
    ctx.lineTo(256, 498);
    ctx.moveTo(320, 340 + shoulderLift);
    ctx.lineTo(280, 432 + shoulderLift);
    ctx.lineTo(300, 422 + shoulderLift);
    ctx.lineTo(256, 498);
    ctx.stroke();
  } else if (cfg.outfitStyle === 'jacket') {
    ctx.fillStyle = '#ece9e1';
    ctx.beginPath();
    ctx.rect(224, 336 + shoulderLift, 64, 182);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.moveTo(136, 424 + shoulderLift);
    ctx.lineTo(182, 412 + shoulderLift);
    ctx.lineTo(182, 436 + shoulderLift);
    ctx.lineTo(134, 448 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(376, 424 + shoulderLift);
    ctx.lineTo(330, 412 + shoulderLift);
    ctx.lineTo(330, 436 + shoulderLift);
    ctx.lineTo(378, 448 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.beginPath();
    ctx.moveTo(222, 336 + shoulderLift);
    ctx.lineTo(222, 518);
    ctx.moveTo(290, 336 + shoulderLift);
    ctx.lineTo(290, 518);
    ctx.stroke();
  } else {
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.roundRect(210, 314 + shoulderLift, 92, 48, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.outfitAccent;
    ctx.beginPath();
    ctx.rect(128, 428 + shoulderLift, 256, 20);
    ctx.fill();
    ctx.stroke();
  }

  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(176, 418 + shoulderLift);
  ctx.lineTo(168, 518);
  ctx.moveTo(336, 418 + shoulderLift);
  ctx.lineTo(344, 518);
  ctx.stroke();

  if (cfg.accessory === 'scarf') {
    ctx.fillStyle = cfg.accessoryColor;
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(286, 368 + shoulderLift);
    ctx.lineTo(336, 378 + shoulderLift);
    ctx.lineTo(352, 494);
    ctx.lineTo(318, 480);
    ctx.lineTo(296, 504);
    ctx.lineTo(278, 398 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(186, 332 + shoulderLift);
    ctx.quadraticCurveTo(256, 356 + shoulderLift, 326, 332 + shoulderLift);
    ctx.lineTo(336, 384 + shoulderLift);
    ctx.quadraticCurveTo(256, 408 + shoulderLift, 176, 384 + shoulderLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawHead(ctx: CanvasRenderingContext2D, cfg: AvatarConfig, st: StrokeStyle) {
  ctx.fillStyle = cfg.skinColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.ellipse(164, 218, 16, 26, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(348, 218, 16, 26, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(170, 186);
  ctx.quadraticCurveTo(170, 108, 256, 108);
  ctx.quadraticCurveTo(342, 108, 342, 186);
  ctx.lineTo(336, 248);
  ctx.quadraticCurveTo(330, 294, 256, 320);
  ctx.quadraticCurveTo(182, 294, 176, 248);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawFaceFeatures(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  st: StrokeStyle,
  mouthOpenOverride?: boolean
) {
  const isGod = cfg.expression === 'god-mode';
  const eyeY = 216;
  const leftEyeX = 216;
  const rightEyeX = 296;

  const drawEye = (cx: number, isLeft: boolean) => {
    const h =
      cfg.expression === 'shocked'
        ? 30
        : cfg.expression === 'sad'
        ? 18
        : cfg.eyeStyle === 'soft'
        ? 25
        : cfg.eyeStyle === 'tired'
        ? 16
        : 22;

    if (isGod) {
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = st.ink;
      ctx.lineWidth = Math.max(4, st.width - 1);
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(cx - 24, eyeY - 10);
        ctx.lineTo(cx + 22, eyeY - 2);
        ctx.lineTo(cx + 16, eyeY + 12);
        ctx.lineTo(cx - 20, eyeY + 10);
      } else {
        ctx.moveTo(cx + 24, eyeY - 10);
        ctx.lineTo(cx - 22, eyeY - 2);
        ctx.lineTo(cx - 16, eyeY + 12);
        ctx.lineTo(cx + 20, eyeY + 10);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = Math.max(4, st.width - 1);
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, 22, h / 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const pupilRadius = cfg.expression === 'shocked' ? 5 : 10;
    ctx.fillStyle = cfg.eyeColor;
    ctx.beginPath();
    ctx.arc(cx, eyeY + (cfg.expression === 'sad' ? 4 : 1), pupilRadius, 0, Math.PI * 2);
    ctx.fill();

    if (cfg.expression !== 'shocked') {
      ctx.fillStyle = st.ink;
      ctx.beginPath();
      ctx.arc(cx, eyeY + (cfg.expression === 'sad' ? 4 : 1), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 5, eyeY - 5, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width + 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 23, eyeY - h * 0.58 + (cfg.expression === 'angry' ? (isLeft ? -2 : 4) : 0));
    ctx.quadraticCurveTo(
      cx,
      eyeY - h * 1.05,
      cx + 23,
      eyeY - h * 0.58 + (cfg.expression === 'angry' ? (isLeft ? 4 : -2) : 0)
    );
    ctx.stroke();
  };

  drawEye(leftEyeX, true);
  drawEye(rightEyeX, false);

  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width + 1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (cfg.expression === 'angry' || isGod) {
    ctx.moveTo(188, 174);
    ctx.lineTo(240, 192);
    ctx.moveTo(324, 174);
    ctx.lineTo(272, 192);
  } else if (cfg.expression === 'shocked') {
    ctx.moveTo(188, 168);
    ctx.quadraticCurveTo(214, 152, 238, 168);
    ctx.moveTo(274, 168);
    ctx.quadraticCurveTo(298, 152, 324, 168);
  } else if (cfg.expression === 'sad') {
    ctx.moveTo(192, 190);
    ctx.lineTo(238, 174);
    ctx.moveTo(320, 190);
    ctx.lineTo(274, 174);
  } else if (cfg.expression === 'pointing') {
    ctx.moveTo(190, 180);
    ctx.lineTo(238, 186);
    ctx.moveTo(274, 184);
    ctx.lineTo(324, 170);
  } else if (cfg.expression === 'talking') {
    ctx.moveTo(190, 178);
    ctx.quadraticCurveTo(216, 168, 238, 178);
    ctx.moveTo(274, 178);
    ctx.quadraticCurveTo(296, 168, 322, 178);
  } else {
    ctx.moveTo(192, 182);
    ctx.lineTo(236, 182);
    ctx.moveTo(276, 182);
    ctx.lineTo(320, 182);
  }
  ctx.stroke();

  ctx.lineWidth = Math.max(4, st.width - 1);
  ctx.beginPath();
  ctx.moveTo(256, 236);
  ctx.lineTo(250, 250);
  ctx.lineTo(258, 252);
  ctx.stroke();

  // Determine lip-flap mouth state
  const shouldOpenMouth =
    mouthOpenOverride !== undefined
      ? mouthOpenOverride
      : cfg.expression === 'talking' || cfg.expression === 'shocked';

  ctx.lineWidth = Math.max(4, st.width - 1);
  ctx.lineJoin = 'round';
  if (shouldOpenMouth) {
    if (cfg.expression === 'shocked') {
      ctx.fillStyle = '#5c1824';
      ctx.beginPath();
      ctx.ellipse(256, 282, 18, 21, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(244, 264, 24, 6);
    } else if (cfg.expression === 'angry') {
      ctx.fillStyle = '#5c1824';
      ctx.beginPath();
      ctx.moveTo(226, 272);
      ctx.lineTo(286, 270);
      ctx.lineTo(280, 300);
      ctx.lineTo(232, 298);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(234, 273, 44, 8);
    } else {
      ctx.fillStyle = '#5c1824';
      ctx.beginPath();
      ctx.moveTo(232, 268);
      ctx.lineTo(280, 268);
      ctx.quadraticCurveTo(278, 298, 256, 298);
      ctx.quadraticCurveTo(234, 298, 232, 268);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e06c7a';
      ctx.beginPath();
      ctx.ellipse(256, 290, 14, 7, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  } else if (cfg.expression === 'angry') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(230, 276);
    ctx.lineTo(282, 274);
    ctx.lineTo(278, 290);
    ctx.lineTo(234, 288);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(232, 282);
    ctx.lineTo(280, 282);
    ctx.stroke();
  } else if (cfg.expression === 'sad') {
    ctx.beginPath();
    ctx.moveTo(236, 286);
    ctx.quadraticCurveTo(256, 272, 276, 286);
    ctx.stroke();
  } else if (cfg.expression === 'pointing') {
    ctx.beginPath();
    ctx.moveTo(236, 276);
    ctx.quadraticCurveTo(258, 284, 282, 268);
    ctx.stroke();
  } else if (isGod) {
    ctx.beginPath();
    ctx.moveTo(236, 278);
    ctx.lineTo(276, 274);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(240, 276);
    ctx.quadraticCurveTo(256, 282, 272, 276);
    ctx.stroke();
  }

  if (cfg.accessory === 'bandage') {
    ctx.save();
    ctx.translate(306, 256);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#f3e5cc';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-20, -9, 40, 18, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d9c3a3';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }

  if (cfg.accessory === 'glasses') {
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 5;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(184, 194, 62, 42, 8);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(266, 194, 62, 42, 8);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(246, 214);
    ctx.lineTo(266, 214);
    ctx.moveTo(166, 208);
    ctx.lineTo(184, 212);
    ctx.moveTo(328, 212);
    ctx.lineTo(346, 208);
    ctx.stroke();
  }

  if (cfg.expression === 'shocked') {
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(332, 136);
    ctx.quadraticCurveTo(356, 174, 344, 192);
    ctx.quadraticCurveTo(332, 206, 320, 192);
    ctx.quadraticCurveTo(310, 174, 332, 136);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(328, 176, 3.5, 7, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (cfg.expression === 'angry') {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 6;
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
  st: StrokeStyle
) {
  ctx.fillStyle = cfg.hairColor;
  ctx.strokeStyle = st.ink;
  ctx.lineWidth = st.width;
  ctx.lineJoin = 'round';

  ctx.beginPath();
  if (cfg.hairStyle === 'spiky') {
    ctx.moveTo(154, 186);
    ctx.lineTo(136, 142 - lift);
    ctx.lineTo(176, 148 - lift);
    ctx.lineTo(182, 92 - lift);
    ctx.lineTo(222, 122 - lift);
    ctx.lineTo(254, 68 - lift);
    ctx.lineTo(286, 118 - lift);
    ctx.lineTo(328, 86 - lift);
    ctx.lineTo(336, 144 - lift);
    ctx.lineTo(376, 140 - lift);
    ctx.lineTo(358, 186);
    ctx.lineTo(328, 178);
    ctx.lineTo(316, 206);
    ctx.lineTo(288, 170);
    ctx.lineTo(260, 214);
    ctx.lineTo(234, 170);
    ctx.lineTo(202, 204);
    ctx.lineTo(180, 178);
  } else if (cfg.hairStyle === 'curtains') {
    ctx.moveTo(156, 204);
    ctx.quadraticCurveTo(154, 98 - lift, 256, 94 - lift);
    ctx.quadraticCurveTo(358, 98 - lift, 356, 204);
    ctx.lineTo(322, 214);
    ctx.quadraticCurveTo(306, 152, 256, 134);
    ctx.quadraticCurveTo(206, 152, 190, 214);
  } else if (cfg.hairStyle === 'swept') {
    ctx.moveTo(156, 194);
    ctx.quadraticCurveTo(150, 96 - lift, 260, 90 - lift);
    ctx.quadraticCurveTo(366, 92 - lift, 360, 192);
    ctx.lineTo(336, 174);
    ctx.quadraticCurveTo(280, 190, 200, 158);
    ctx.lineTo(182, 206);
  } else if (cfg.hairStyle === 'twinbangs') {
    ctx.moveTo(152, 210);
    ctx.quadraticCurveTo(150, 92 - lift, 256, 88 - lift);
    ctx.quadraticCurveTo(362, 92 - lift, 360, 210);
    ctx.lineTo(340, 272);
    ctx.lineTo(324, 214);
    ctx.lineTo(302, 174);
    ctx.lineTo(278, 194);
    ctx.lineTo(256, 166);
    ctx.lineTo(234, 194);
    ctx.lineTo(210, 174);
    ctx.lineTo(188, 214);
    ctx.lineTo(172, 272);
  } else {
    ctx.moveTo(152, 198);
    ctx.quadraticCurveTo(148, 94 - lift, 256, 88 - lift);
    ctx.quadraticCurveTo(364, 94 - lift, 360, 198);
    ctx.lineTo(338, 186);
    ctx.lineTo(326, 212);
    ctx.lineTo(298, 168);
    ctx.lineTo(274, 204);
    ctx.lineTo(246, 166);
    ctx.lineTo(222, 206);
    ctx.lineTo(192, 170);
    ctx.lineTo(176, 210);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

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
    ctx.roundRect(136, 190, 32, 62, 12);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(344, 190, 32, 62, 12);
    ctx.fill();
    ctx.stroke();
  }
}

function drawActionHand(
  ctx: CanvasRenderingContext2D,
  cfg: AvatarConfig,
  st: StrokeStyle
) {
  if (cfg.expression === 'pointing') {
    ctx.save();
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.lineJoin = 'round';
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(352, 418);
    ctx.lineTo(444, 372);
    ctx.lineTo(462, 424);
    ctx.lineTo(362, 476);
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
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = st.width;
    ctx.lineJoin = 'round';
    ctx.fillStyle = cfg.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(132, 446);
    ctx.lineTo(106, 368);
    ctx.lineTo(148, 358);
    ctx.lineTo(176, 434);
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

export function renderAvatarToCanvas(
  canvas: HTMLCanvasElement,
  cfg: AvatarConfig,
  size = 512,
  options?: { mouthOpen?: boolean }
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
    ctx.fillStyle = '#101526';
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

  const st = getStroke(cfg);
  ctx.save();
  const scale = size / 512;
  ctx.scale(scale, scale);

  if (cfg.flipHorizontal) {
    ctx.translate(512, 0);
    ctx.scale(-1, 1);
  }

  const hairLift = cfg.expression === 'god-mode' ? 18 : cfg.expression === 'shocked' ? 8 : 0;

  if (cfg.expression === 'god-mode') {
    drawGodAura(ctx, st);
  }

  drawBackHair(ctx, cfg, hairLift, st);
  drawTorsoAndOutfit(ctx, cfg, st);
  drawHead(ctx, cfg, st);
  drawFaceFeatures(ctx, cfg, st, options?.mouthOpen);
  drawFrontHair(ctx, cfg, hairLift, st);
  drawActionHand(ctx, cfg, st);

  ctx.restore();
}

export function exportAvatarDataUrl(
  cfg: AvatarConfig,
  size = 1024,
  options?: { mouthOpen?: boolean }
): string {
  const canvas = document.createElement('canvas');
  renderAvatarToCanvas(canvas, cfg, size, options);
  return canvas.toDataURL('image/png');
}
