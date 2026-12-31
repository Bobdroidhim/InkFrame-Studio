/**
 * Multi-layered 16:9 2D Vector Background Engine.
 * Draws atmospheric hand-drawn cartoon storytime environments with parallax depth,
 * moody sky gradients, architectural silhouettes, foreground props, and animated
 * atmospheric particles (rain streaks, glowing dust motes, lightning flashes, embers).
 */

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawRoundedCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  fill: string,
  outline?: string
) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.45, cy + h * 0.35);
  ctx.bezierCurveTo(
    cx - w * 0.55,
    cy - h * 0.05,
    cx - w * 0.32,
    cy - h * 0.38,
    cx - w * 0.12,
    cy - h * 0.25
  );
  ctx.bezierCurveTo(
    cx - w * 0.04,
    cy - h * 0.65,
    cx + w * 0.26,
    cy - h * 0.62,
    cx + w * 0.3,
    cy - h * 0.22
  );
  ctx.bezierCurveTo(
    cx + w * 0.5,
    cy - h * 0.28,
    cx + w * 0.58,
    cy + h * 0.05,
    cx + w * 0.46,
    cy + h * 0.35
  );
  ctx.closePath();
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

function drawDustParticles(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  count: number,
  color: string,
  seed: number,
  rise = false
) {
  const rand = seededRandom(seed);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const bx = rand() * W;
    const by = rand() * H;
    const r = 1.5 + rand() * 3.2;
    const speed = 10 + rand() * 24;
    const drift = rand() * Math.PI * 2;
    const x = (bx + Math.sin(timeSec * 0.9 + drift) * 28 + W) % W;
    const y = rise
      ? ((by - timeSec * speed) % H + H) % H
      : (by + Math.cos(timeSec * 0.6 + drift) * 18 + H) % H;
    const alpha = 0.22 + 0.5 * (0.5 + 0.5 * Math.sin(timeSec * 2.1 + drift));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRainStreaks(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  count: number,
  alpha = 0.35,
  color = '#d8e8ff'
) {
  const rand = seededRandom(9012);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const bx = rand() * (W + 300) - 150;
    const by = rand() * H;
    const speed = 620 + rand() * 380;
    const len = 26 + rand() * 44;
    const y = (by + timeSec * speed) % (H + 120) - 60;
    const x = (bx - timeSec * 150 + W + 300) % (W + 300) - 150;
    ctx.globalAlpha = alpha * (0.4 + rand() * 0.6);
    ctx.lineWidth = 1.2 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.24, y + len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawNightRooftop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a0f24');
  sky.addColorStop(0.48, '#172344');
  sky.addColorStop(0.82, '#2a345c');
  sky.addColorStop(1, '#121521');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stars (far layer)
  ctx.save();
  ctx.translate(px * 0.12, py * 0.12);
  const rand = seededRandom(101);
  for (let i = 0; i < 65; i++) {
    const sx = rand() * W;
    const sy = rand() * (H * 0.56);
    const sr = 0.8 + rand() * 2.1;
    const twinkle = 0.45 + 0.55 * Math.sin(timeSec * (1.2 + rand() * 2.2) + i);
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = i % 5 === 0 ? '#fde68a' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Moon glow + crescent moon
  ctx.save();
  ctx.translate(px * 0.16, py * 0.16);
  const moonX = W * 0.78;
  const moonY = H * 0.21;
  const glow = ctx.createRadialGradient(moonX, moonY, 18, moonX, moonY, 190);
  glow.addColorStop(0, 'rgba(252, 232, 165, 0.36)');
  glow.addColorStop(0.45, 'rgba(191, 219, 254, 0.12)');
  glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 190, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#121b38';
  ctx.beginPath();
  ctx.arc(moonX + 18, moonY - 12, 39, 0, Math.PI * 2);
  ctx.fill();

  // Slow drifting night clouds
  const drift = (timeSec * 8) % (W + 380);
  drawRoundedCloud(ctx, ((220 + drift) % (W + 380)) - 190, 150, 260, 68, 'rgba(30,41,70,0.68)');
  drawRoundedCloud(ctx, ((760 + drift * 0.7) % (W + 380)) - 190, 220, 310, 74, 'rgba(24,35,62,0.58)');
  drawRoundedCloud(ctx, ((1080 + drift * 0.5) % (W + 380)) - 190, 128, 220, 56, 'rgba(36,48,80,0.55)');
  ctx.restore();

  // Distant skyline silhouette (mid-far)
  ctx.save();
  ctx.translate(px * 0.32, py * 0.28);
  const bRand = seededRandom(204);
  ctx.fillStyle = '#11182c';
  ctx.strokeStyle = '#090c14';
  ctx.lineWidth = 3;
  let bx = -40;
  while (bx < W + 60) {
    const bw = 64 + Math.floor(bRand() * 88);
    const bh = 130 + Math.floor(bRand() * 210);
    const by = H * 0.7 - bh;
    ctx.fillRect(bx, by, bw, H - by);
    ctx.strokeRect(bx, by, bw, H - by);

    // Lit city windows
    for (let wy = by + 18; wy < H * 0.64; wy += 24) {
      for (let wx = bx + 12; wx < bx + bw - 16; wx += 18) {
        if (bRand() > 0.56) {
          ctx.fillStyle = bRand() > 0.25 ? '#fbbf24' : '#7dd3fc';
          ctx.globalAlpha = 0.55 + bRand() * 0.35;
          ctx.fillRect(wx, wy, 8, 12);
          ctx.globalAlpha = 1;
        }
      }
    }
    ctx.fillStyle = '#11182c';
    bx += bw - 4;
  }

  // Water tower silhouette on left
  const tx = W * 0.14;
  const ty = H * 0.38;
  ctx.strokeStyle = '#0a0d16';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tx - 24, ty + 62);
  ctx.lineTo(tx - 38, H * 0.72);
  ctx.moveTo(tx + 24, ty + 62);
  ctx.lineTo(tx + 38, H * 0.72);
  ctx.moveTo(tx - 30, ty + 96);
  ctx.lineTo(tx + 30, ty + 96);
  ctx.moveTo(tx - 34, ty + 132);
  ctx.lineTo(tx + 34, ty + 132);
  ctx.stroke();

  ctx.fillStyle = '#161e33';
  ctx.fillRect(tx - 34, ty, 68, 64);
  ctx.strokeRect(tx - 34, ty, 68, 64);
  ctx.beginPath();
  ctx.moveTo(tx - 40, ty);
  ctx.lineTo(tx, ty - 34);
  ctx.lineTo(tx + 40, ty);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Midground chain-link fence & rooftop parapet
  ctx.save();
  ctx.translate(px * 0.65, py * 0.45);
  const railTop = H * 0.57;
  const parapetTop = H * 0.74;

  // Chain-link mesh
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let x = -120; x < W + 160; x += 26) {
    ctx.moveTo(x, railTop);
    ctx.lineTo(x + 90, parapetTop);
    ctx.moveTo(x, parapetTop);
    ctx.lineTo(x + 90, railTop);
  }
  ctx.stroke();

  // Fence top bar + posts
  ctx.strokeStyle = '#090b12';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-40, railTop);
  ctx.lineTo(W + 40, railTop);
  ctx.stroke();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-40, railTop - 1);
  ctx.lineTo(W + 40, railTop - 1);
  ctx.stroke();

  for (let x = 20; x < W + 40; x += 210) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#090b12';
    ctx.lineWidth = 4;
    ctx.fillRect(x, railTop - 8, 10, parapetTop - railTop + 12);
    ctx.strokeRect(x, railTop - 8, 10, parapetTop - railTop + 12);
  }

  // Concrete ledge & rooftop deck (foreground)
  ctx.fillStyle = '#242b3d';
  ctx.strokeStyle = '#090b12';
  ctx.lineWidth = 5;
  ctx.fillRect(-50, parapetTop, W + 100, 34);
  ctx.strokeRect(-50, parapetTop, W + 100, 34);

  const deckGrad = ctx.createLinearGradient(0, parapetTop + 34, 0, H);
  deckGrad.addColorStop(0, '#191f2e');
  deckGrad.addColorStop(1, '#0d1018');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(-50, parapetTop + 34, W + 100, H - parapetTop);

  // Subtle moonlight rim highlight on parapet
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.32)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-50, parapetTop + 3);
  ctx.lineTo(W + 50, parapetTop + 3);
  ctx.stroke();
  ctx.restore();

  // Ambient drifting night dust motes
  drawDustParticles(ctx, W, H, timeSec, 28, '#fde68a', 401);
}

function drawSchoolHallway(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  // Back wall warm slate
  const backGrad = ctx.createLinearGradient(0, 0, 0, H);
  backGrad.addColorStop(0, '#d8cfb8');
  backGrad.addColorStop(0.65, '#c4b89c');
  backGrad.addColorStop(1, '#7a6c58');
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(px * 0.35, py * 0.25);

  const vx = W * 0.5;
  const vy = H * 0.43;

  // Ceiling
  ctx.fillStyle = '#ece6d9';
  ctx.strokeStyle = '#181a20';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-40, -20);
  ctx.lineTo(W + 40, -20);
  ctx.lineTo(vx + 220, vy - 120);
  ctx.lineTo(vx - 220, vy - 120);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Checkered perspective floor
  ctx.fillStyle = '#dcd6c8';
  ctx.beginPath();
  ctx.moveTo(-40, H + 20);
  ctx.lineTo(W + 40, H + 20);
  ctx.lineTo(vx + 220, vy + 140);
  ctx.lineTo(vx - 220, vy + 140);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tile perspective lines
  ctx.strokeStyle = 'rgba(24, 26, 32, 0.2)';
  ctx.lineWidth = 2;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(vx + i * 36, vy + 140);
    ctx.lineTo(vx + i * 190, H + 20);
    ctx.stroke();
  }
  for (let r = 0; r < 6; r++) {
    const t = Math.pow(r / 5, 1.55);
    const y = vy + 140 + t * (H - (vy + 140));
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Far hallway end wall + double door
  ctx.fillStyle = '#b4a992';
  ctx.strokeStyle = '#181a20';
  ctx.lineWidth = 4;
  ctx.fillRect(vx - 220, vy - 120, 440, 260);
  ctx.strokeRect(vx - 220, vy - 120, 440, 260);

  ctx.fillStyle = '#5c4134';
  ctx.fillRect(vx - 72, vy - 40, 144, 180);
  ctx.strokeRect(vx - 72, vy - 40, 144, 180);
  ctx.fillStyle = '#f5e1a4';
  ctx.fillRect(vx - 54, vy - 20, 44, 62);
  ctx.fillRect(vx + 10, vy - 20, 44, 62);
  ctx.strokeRect(vx - 54, vy - 20, 44, 62);
  ctx.strokeRect(vx + 10, vy - 20, 44, 62);

  // Left wall perspective lockers
  ctx.fillStyle = '#4f7399';
  ctx.beginPath();
  ctx.moveTo(-40, 48);
  ctx.lineTo(vx - 220, vy - 95);
  ctx.lineTo(vx - 220, vy + 140);
  ctx.lineTo(-40, H - 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Individual locker doors
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6;
    const t1 = (i + 1) / 6;
    const x0 = -30 + t0 * (vx - 190);
    const x1 = -30 + t1 * (vx - 190);
    const yt0 = 60 + t0 * (vy - 155);
    const yt1 = 60 + t1 * (vy - 155);
    const yb0 = H - 24 + t0 * (vy + 140 - (H - 24));
    const yb1 = H - 24 + t1 * (vy + 140 - (H - 24));

    ctx.fillStyle = i % 2 === 0 ? '#5c82aa' : '#4d7094';
    ctx.beginPath();
    ctx.moveTo(x0, yt0);
    ctx.lineTo(x1, yt1);
    ctx.lineTo(x1, yb1);
    ctx.lineTo(x0, yb0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Locker vents
    const mx = (x0 + x1) * 0.5;
    const my = yt0 + (yb0 - yt0) * 0.14;
    ctx.strokeStyle = '#182436';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(mx - 12 * (1 - t0 * 0.55), my);
    ctx.lineTo(mx + 12 * (1 - t0 * 0.55), my);
    ctx.moveTo(mx - 12 * (1 - t0 * 0.55), my + 8);
    ctx.lineTo(mx + 12 * (1 - t0 * 0.55), my + 8);
    ctx.stroke();
    ctx.strokeStyle = '#181a20';
    ctx.lineWidth = 4;
  }

  // Right wall warm sunlit windows
  ctx.fillStyle = '#d1c7b2';
  ctx.beginPath();
  ctx.moveTo(W + 40, -20);
  ctx.lineTo(vx + 220, vy - 120);
  ctx.lineTo(vx + 220, vy + 140);
  ctx.lineTo(W + 40, H + 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  for (let i = 0; i < 3; i++) {
    const t0 = i * 0.3 + 0.08;
    const t1 = t0 + 0.22;
    const x0 = W - t0 * (W - (vx + 220));
    const x1 = W - t1 * (W - (vx + 220));
    const yt0 = 36 + t0 * (vy - 120);
    const yt1 = 36 + t1 * (vy - 120);
    const yb0 = H * 0.56 - t0 * (H * 0.56 - (vy + 35));
    const yb1 = H * 0.56 - t1 * (H * 0.56 - (vy + 35));

    const winGrad = ctx.createLinearGradient(x0, yt0, x1, yb1);
    winGrad.addColorStop(0, '#fef08a');
    winGrad.addColorStop(1, '#fbbf24');
    ctx.fillStyle = winGrad;
    ctx.beginPath();
    ctx.moveTo(x0, yt0);
    ctx.lineTo(x1, yt1);
    ctx.lineTo(x1, yb1);
    ctx.lineTo(x0, yb0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Diagonal sunbeam shaft across floor
    ctx.save();
    ctx.fillStyle = 'rgba(254, 240, 138, 0.2)';
    ctx.beginPath();
    ctx.moveTo(x0, yb0);
    ctx.lineTo(x1, yb1);
    ctx.lineTo(x1 - 460, H + 20);
    ctx.lineTo(x0 - 520, H + 20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  drawDustParticles(ctx, W, H, timeSec, 34, '#fef9c3', 502);
}

function drawSuburbanStreet(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  // Dusk lavender-to-peach sky
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  sky.addColorStop(0, '#2e3559');
  sky.addColorStop(0.42, '#645c82');
  sky.addColorStop(0.78, '#c98677');
  sky.addColorStop(1, '#f4c089');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Soft dusk sun glow
  const sunGlow = ctx.createRadialGradient(W * 0.34, H * 0.56, 12, W * 0.34, H * 0.56, 260);
  sunGlow.addColorStop(0, 'rgba(254, 243, 199, 0.7)');
  sunGlow.addColorStop(0.4, 'rgba(251, 146, 60, 0.28)');
  sunGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(W * 0.34, H * 0.56, 260, 0, Math.PI * 2);
  ctx.fill();

  // Clouds
  ctx.save();
  ctx.translate(px * 0.15, py * 0.12);
  const drift = (timeSec * 6) % (W + 400);
  drawRoundedCloud(ctx, ((260 + drift) % (W + 400)) - 200, 175, 290, 68, 'rgba(244, 176, 145, 0.48)');
  drawRoundedCloud(ctx, ((840 + drift * 0.65) % (W + 400)) - 200, 130, 320, 74, 'rgba(130, 114, 155, 0.55)');
  ctx.restore();

  // Distant hills / trees
  ctx.save();
  ctx.translate(px * 0.28, py * 0.2);
  ctx.fillStyle = '#33364f';
  ctx.beginPath();
  ctx.moveTo(-40, H * 0.72);
  ctx.quadraticCurveTo(W * 0.18, H * 0.46, W * 0.42, H * 0.62);
  ctx.quadraticCurveTo(W * 0.72, H * 0.44, W + 40, H * 0.64);
  ctx.lineTo(W + 40, H);
  ctx.lineTo(-40, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Midground houses + trees + power poles
  ctx.save();
  ctx.translate(px * 0.52, py * 0.35);

  const houses = [
    { x: 60, y: H * 0.49, w: 185, h: 150, body: '#45475e', roof: '#2c2d40' },
    { x: 310, y: H * 0.53, w: 155, h: 122, body: '#524b60', roof: '#2f293b' },
    { x: 760, y: H * 0.5, w: 210, h: 145, body: '#41495e', roof: '#272c3c' },
    { x: 1020, y: H * 0.52, w: 190, h: 130, body: '#4e485c', roof: '#2d2838' },
  ];

  ctx.strokeStyle = '#11131a';
  ctx.lineWidth = 4;
  for (const h of houses) {
    ctx.fillStyle = h.body;
    ctx.fillRect(h.x, h.y, h.w, h.h);
    ctx.strokeRect(h.x, h.y, h.w, h.h);

    ctx.fillStyle = h.roof;
    ctx.beginPath();
    ctx.moveTo(h.x - 16, h.y);
    ctx.lineTo(h.x + h.w * 0.5, h.y - 54);
    ctx.lineTo(h.x + h.w + 16, h.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm glowing windows
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(h.x + 28, h.y + 34, 38, 42);
    ctx.strokeRect(h.x + 28, h.y + 34, 38, 42);
    ctx.fillRect(h.x + h.w - 66, h.y + 34, 38, 42);
    ctx.strokeRect(h.x + h.w - 66, h.y + 34, 38, 42);
  }

  // Tree silhouettes
  const trees = [265, 520, 710, 990];
  for (const tx of trees) {
    ctx.fillStyle = '#252636';
    ctx.fillRect(tx - 8, H * 0.58, 16, 86);
    ctx.beginPath();
    ctx.arc(tx, H * 0.54, 42, 0, Math.PI * 2);
    ctx.arc(tx - 28, H * 0.57, 30, 0, Math.PI * 2);
    ctx.arc(tx + 28, H * 0.56, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // Utility poles & curving power lines
  ctx.fillStyle = '#1e1b26';
  ctx.strokeStyle = '#0e0d12';
  ctx.lineWidth = 4;
  for (const pxPos of [170, 620, 1080]) {
    ctx.fillRect(pxPos - 6, H * 0.16, 12, H * 0.55);
    ctx.fillRect(pxPos - 36, H * 0.21, 72, 8);
    ctx.fillRect(pxPos - 26, H * 0.27, 52, 6);
  }
  ctx.strokeStyle = '#11131a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-40, H * 0.22);
  ctx.quadraticCurveTo(65, H * 0.3, 170, H * 0.21);
  ctx.quadraticCurveTo(395, H * 0.31, 620, H * 0.21);
  ctx.quadraticCurveTo(850, H * 0.32, 1080, H * 0.21);
  ctx.quadraticCurveTo(1200, H * 0.29, W + 40, H * 0.22);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-40, H * 0.28);
  ctx.quadraticCurveTo(75, H * 0.35, 170, H * 0.27);
  ctx.quadraticCurveTo(395, H * 0.37, 620, H * 0.27);
  ctx.quadraticCurveTo(850, H * 0.37, 1080, H * 0.27);
  ctx.quadraticCurveTo(1200, H * 0.35, W + 40, H * 0.28);
  ctx.stroke();
  ctx.restore();

  // Foreground sidewalk + curb + asphalt street
  ctx.save();
  ctx.translate(px * 0.78, py * 0.48);
  ctx.fillStyle = '#474c5c';
  ctx.strokeStyle = '#11131a';
  ctx.lineWidth = 4;
  ctx.fillRect(-50, H * 0.69, W + 100, 44);
  ctx.strokeRect(-50, H * 0.69, W + 100, 44);

  ctx.fillStyle = '#252936';
  ctx.fillRect(-50, H * 0.75, W + 100, H * 0.35);

  // Dashed lane line
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 6;
  ctx.setLineDash([48, 38]);
  ctx.beginPath();
  ctx.moveTo(-40, H * 0.87);
  ctx.lineTo(W + 40, H * 0.87);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  drawDustParticles(ctx, W, H, timeSec, 22, '#fde68a', 603, true);
}

function drawStormySky(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  // Periodic dramatic lightning flash
  const flashCycle = (timeSec * 0.45) % 1;
  const flashAlpha =
    flashCycle > 0.92 && flashCycle < 0.97
      ? Math.sin(((flashCycle - 0.92) / 0.05) * Math.PI) * 0.85
      : 0;

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#101622');
  sky.addColorStop(0.55, '#1f2b3d');
  sky.addColorStop(1, '#0e131b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  if (flashAlpha > 0.02) {
    ctx.fillStyle = `rgba(219, 234, 254, ${flashAlpha * 0.28})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Heavy layered storm clouds
  ctx.save();
  ctx.translate(px * 0.22, py * 0.16);
  const drift = Math.sin(timeSec * 0.35) * 35;
  drawRoundedCloud(ctx, 210 + drift, 120, 460, 150, '#2a3444', '#0f131c');
  drawRoundedCloud(ctx, 640 - drift * 0.7, 92, 540, 165, '#222b3a', '#0f131c');
  drawRoundedCloud(ctx, 1080 + drift * 0.8, 130, 470, 150, '#283242', '#0f131c');
  drawRoundedCloud(ctx, 380 - drift * 0.5, 225, 420, 118, '#364357', '#111622');
  drawRoundedCloud(ctx, 900 + drift * 0.6, 218, 430, 116, '#334155', '#111622');

  // Jagged lightning fork
  if (flashAlpha > 0.05 || Math.sin(timeSec * 0.9) > 0.86) {
    const boltAlpha = Math.max(flashAlpha, 0.55);
    ctx.save();
    ctx.globalAlpha = boltAlpha;
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 14;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.72, 110);
    ctx.lineTo(W * 0.69, 235);
    ctx.lineTo(W * 0.74, 250);
    ctx.lineTo(W * 0.68, 395);
    ctx.lineTo(W * 0.72, 405);
    ctx.lineTo(W * 0.66, 560);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Dark silhouetted city skyline ridge
  ctx.save();
  ctx.translate(px * 0.55, py * 0.35);
  const rand = seededRandom(709);
  ctx.fillStyle = '#0c1017';
  ctx.strokeStyle = '#05070a';
  ctx.lineWidth = 3;
  let bx = -40;
  while (bx < W + 60) {
    const bw = 58 + Math.floor(rand() * 92);
    const bh = 95 + Math.floor(rand() * 145);
    ctx.fillRect(bx, H - bh, bw, bh + 30);
    ctx.strokeRect(bx, H - bh, bw, bh + 30);
    bx += bw - 4;
  }
  ctx.restore();

  // Foreground slanted rain streaks
  drawRainStreaks(ctx, W, H, timeSec, 115, 0.44);
}

function drawCelestialRealm(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  // Radiant indigo-to-gold sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0f122b');
  sky.addColorStop(0.45, '#2b2254');
  sky.addColorStop(0.8, '#7c4d2f');
  sky.addColorStop(1, '#1d182e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Rotating concentric celestial rings
  ctx.save();
  ctx.translate(W * 0.5 + px * 0.18, H * 0.42 + py * 0.18);
  const sunGlow = ctx.createRadialGradient(0, 0, 20, 0, 0, 340);
  sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.45)');
  sunGlow.addColorStop(0.45, 'rgba(245, 158, 11, 0.18)');
  sunGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 340, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(timeSec * 0.08);
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.rotate(-timeSec * 0.05);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 22]);
  ctx.beginPath();
  ctx.arc(0, 0, 290, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Floating stone monoliths & golden arches
  ctx.save();
  ctx.translate(px * 0.45, py * 0.35);
  const bob1 = Math.sin(timeSec * 1.1) * 10;
  const bob2 = Math.cos(timeSec * 0.9) * 12;

  const drawIsland = (ix: number, iy: number, iw: number, ih: number) => {
    ctx.fillStyle = '#25213d';
    ctx.strokeStyle = '#0d0c18';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ix - iw / 2, iy);
    ctx.lineTo(ix + iw / 2, iy);
    ctx.lineTo(ix + iw * 0.25, iy + ih);
    ctx.lineTo(ix - iw * 0.08, iy + ih * 1.25);
    ctx.lineTo(ix - iw * 0.36, iy + ih * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gold top edge rim
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(ix - iw / 2 + 4, iy + 2);
    ctx.lineTo(ix + iw / 2 - 4, iy + 2);
    ctx.stroke();
  };

  drawIsland(W * 0.16, H * 0.48 + bob1, 175, 58);
  drawIsland(W * 0.84, H * 0.44 + bob2, 190, 66);

  // Pillars on floating islands
  ctx.fillStyle = '#332d52';
  ctx.strokeStyle = '#0d0c18';
  ctx.lineWidth = 3.5;
  ctx.fillRect(W * 0.13, H * 0.32 + bob1, 22, H * 0.16);
  ctx.strokeRect(W * 0.13, H * 0.32 + bob1, 22, H * 0.16);
  ctx.fillRect(W * 0.86, H * 0.27 + bob2, 26, H * 0.17);
  ctx.strokeRect(W * 0.86, H * 0.27 + bob2, 26, H * 0.17);
  ctx.restore();

  // Foreground celestial marble floor band + luminous clouds
  ctx.save();
  ctx.translate(px * 0.72, py * 0.48);
  drawRoundedCloud(ctx, 180, H * 0.88, 520, 120, 'rgba(251, 191, 36, 0.2)');
  drawRoundedCloud(ctx, W - 200, H * 0.86, 540, 130, 'rgba(167, 139, 250, 0.18)');
  ctx.fillStyle = '#191529';
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.fillRect(-50, H * 0.86, W + 100, H * 0.25);
  ctx.beginPath();
  ctx.moveTo(-50, H * 0.86);
  ctx.lineTo(W + 50, H * 0.86);
  ctx.stroke();
  ctx.restore();

  drawDustParticles(ctx, W, H, timeSec, 42, '#fde047', 808, true);
}

function drawAbandonedClassroom(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  ctx.fillStyle = '#2c2930';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(px * 0.3, py * 0.22);
  // Warm dusk wall gradient
  const wall = ctx.createLinearGradient(0, 0, W, H);
  wall.addColorStop(0, '#44393b');
  wall.addColorStop(1, '#2a242b');
  ctx.fillStyle = wall;
  ctx.fillRect(-40, -20, W + 80, H * 0.72);

  // Tall dusk windows on right
  ctx.strokeStyle = '#121318';
  ctx.lineWidth = 5;
  for (let i = 0; i < 2; i++) {
    const wx = W * 0.72 + i * 165;
    const g = ctx.createLinearGradient(wx, 80, wx, 410);
    g.addColorStop(0, '#d97742');
    g.addColorStop(1, '#f4b56a');
    ctx.fillStyle = g;
    ctx.fillRect(wx, 95, 130, 300);
    ctx.strokeRect(wx, 95, 130, 300);
    ctx.beginPath();
    ctx.moveTo(wx + 65, 95);
    ctx.lineTo(wx + 65, 395);
    ctx.moveTo(wx, 245);
    ctx.lineTo(wx + 130, 245);
    ctx.stroke();
  }

  // Green chalkboard
  ctx.fillStyle = '#274636';
  ctx.fillRect(140, 120, 620, 250);
  ctx.strokeStyle = '#6b4d38';
  ctx.lineWidth = 14;
  ctx.strokeRect(140, 120, 620, 250);
  ctx.strokeStyle = '#121318';
  ctx.lineWidth = 3;
  ctx.strokeRect(133, 113, 634, 264);

  // Faint chalk lines
  ctx.strokeStyle = 'rgba(241,245,249,0.28)';
  ctx.lineWidth = 2.5;
  for (let r = 0; r < 3; r++) {
    ctx.beginPath();
    ctx.moveTo(190, 185 + r * 42);
    ctx.lineTo(520 - r * 70, 185 + r * 42);
    ctx.stroke();
  }

  // Floor
  ctx.fillStyle = '#4a3d34';
  ctx.fillRect(-50, H * 0.68, W + 100, H * 0.4);
  ctx.restore();

  // Foreground desks silhouette
  ctx.save();
  ctx.translate(px * 0.72, py * 0.46);
  ctx.fillStyle = '#33251e';
  ctx.strokeStyle = '#0e0c0a';
  ctx.lineWidth = 4;
  for (const dx of [90, 480, 910]) {
    ctx.fillRect(dx, H * 0.76, 220, 26);
    ctx.strokeRect(dx, H * 0.76, 220, 26);
    ctx.fillRect(dx + 18, H * 0.79, 14, 150);
    ctx.fillRect(dx + 188, H * 0.79, 14, 150);
  }
  ctx.restore();

  drawDustParticles(ctx, W, H, timeSec, 32, '#fed7aa', 912);
}

function drawTrainStation(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.58, '#233047');
  sky.addColorStop(1, '#121822');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(px * 0.35, py * 0.25);
  // Awning canopy + support pillars
  ctx.fillStyle = '#2d3748';
  ctx.strokeStyle = '#0c0f15';
  ctx.lineWidth = 5;
  ctx.fillRect(-40, 80, W + 80, 56);
  ctx.strokeRect(-40, 80, W + 80, 56);

  // Overhead fluorescent light tubes
  for (const lx of [220, 640, 1060]) {
    const glow = ctx.createRadialGradient(lx, 142, 8, lx, 165, 190);
    glow.addColorStop(0, 'rgba(224, 242, 254, 0.4)');
    glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, 165, 190, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(lx - 64, 136, 128, 9);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(lx - 12, 136, 24, H * 0.56);
    ctx.strokeRect(lx - 12, 136, 24, H * 0.56);
  }
  ctx.restore();

  // Platform concrete + yellow tactile safety strip
  ctx.save();
  ctx.translate(px * 0.72, py * 0.45);
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0b0e14';
  ctx.lineWidth = 5;
  ctx.fillRect(-50, H * 0.7, W + 100, H * 0.35);
  ctx.strokeRect(-50, H * 0.7, W + 100, H * 0.35);

  ctx.fillStyle = '#eab308';
  ctx.fillRect(-50, H * 0.72, W + 100, 18);
  ctx.restore();

  drawRainStreaks(ctx, W, H, timeSec, 55, 0.22);
}

function drawCliffOverlook(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.78);
  sky.addColorStop(0, '#2c2246');
  sky.addColorStop(0.38, '#7a3c4a');
  sky.addColorStop(0.72, '#d47444');
  sky.addColorStop(1, '#f4c06d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(px * 0.16, py * 0.12);
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(W * 0.52, H * 0.54, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Far mountain ranges
  ctx.save();
  ctx.translate(px * 0.32, py * 0.24);
  ctx.fillStyle = '#3d2842';
  ctx.beginPath();
  ctx.moveTo(-40, H);
  ctx.lineTo(140, H * 0.52);
  ctx.lineTo(360, H * 0.64);
  ctx.lineTo(620, H * 0.48);
  ctx.lineTo(900, H * 0.6);
  ctx.lineTo(1160, H * 0.46);
  ctx.lineTo(W + 60, H * 0.65);
  ctx.lineTo(W + 60, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Foreground rocky cliff edge
  ctx.save();
  ctx.translate(px * 0.72, py * 0.48);
  ctx.fillStyle = '#1b1724';
  ctx.strokeStyle = '#09070d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-50, H * 0.72);
  ctx.lineTo(W * 0.28, H * 0.74);
  ctx.lineTo(W * 0.46, H * 0.8);
  ctx.lineTo(W * 0.78, H * 0.76);
  ctx.lineTo(W + 60, H * 0.82);
  ctx.lineTo(W + 60, H + 40);
  ctx.lineTo(-50, H + 40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-40, H * 0.72);
  ctx.lineTo(W * 0.28, H * 0.74);
  ctx.lineTo(W * 0.46, H * 0.8);
  ctx.stroke();
  ctx.restore();

  drawDustParticles(ctx, W, H, timeSec, 28, '#fde68a', 777, true);
}

function drawCosmicVoid(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  px: number,
  py: number
) {
  const sky = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.45, W * 0.7);
  sky.addColorStop(0, '#2a1e10');
  sky.addColorStop(0.5, '#12101a');
  sky.addColorStop(1, '#07070b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Radiating speed lines
  ctx.save();
  ctx.translate(W * 0.5 + px * 0.25, H * 0.46 + py * 0.25);
  ctx.rotate(timeSec * 0.06);
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    const inner = 130 + (i % 3) * 40;
    const outer = 780;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(251, 191, 36, 0.42)' : 'rgba(254, 240, 138, 0.16)';
    ctx.lineWidth = i % 4 === 0 ? 5 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    ctx.stroke();
  }
  ctx.restore();

  drawDustParticles(ctx, W, H, timeSec, 50, '#fde047', 999, true);
}

export function drawLayeredBackground(
  ctx: CanvasRenderingContext2D,
  presetId: string,
  W: number,
  H: number,
  timeSec = 0,
  camScale = 1,
  camX = 0,
  camY = 0
): void {
  ctx.save();
  // Apply subtle overall zoom/center framing while letting inner layers parallax
  ctx.translate(W / 2, H / 2);
  ctx.scale(camScale, camScale);
  ctx.translate(-W / 2, -H / 2);

  switch (presetId) {
    case 'highschool-hallway':
      drawSchoolHallway(ctx, W, H, timeSec, camX, camY);
      break;
    case 'suburban-street':
      drawSuburbanStreet(ctx, W, H, timeSec, camX, camY);
      break;
    case 'stormy-sky':
      drawStormySky(ctx, W, H, timeSec, camX, camY);
      break;
    case 'celestial-realm':
      drawCelestialRealm(ctx, W, H, timeSec, camX, camY);
      break;
    case 'abandoned-classroom':
      drawAbandonedClassroom(ctx, W, H, timeSec, camX, camY);
      break;
    case 'train-station':
      drawTrainStation(ctx, W, H, timeSec, camX, camY);
      break;
    case 'cliff-overlook':
      drawCliffOverlook(ctx, W, H, timeSec, camX, camY);
      break;
    case 'cosmic-void':
      drawCosmicVoid(ctx, W, H, timeSec, camX, camY);
      break;
    case 'night-rooftop':
    default:
      drawNightRooftop(ctx, W, H, timeSec, camX, camY);
      break;
  }

  ctx.restore();
}

export function exportBackgroundDataUrl(
  presetId: string,
  width = 1280,
  height = 720,
  timeSec = 1.4
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawLayeredBackground(ctx, presetId, width, height, timeSec, 1, 0, 0);
  return canvas.toDataURL('image/png');
}
