import * as THREE from 'three';

export interface ProceduralTextureSet {
  terracottaRoof: THREE.CanvasTexture;
  housePlaster: THREE.CanvasTexture;
  forestGround: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  foliage: THREE.CanvasTexture;
  parachuteStripes: THREE.CanvasTexture;
  portalRing: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  warmGroundGlow: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  heartGlow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  agulhasGranite: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const textures: THREE.CanvasTexture[] = [];

  const register = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Colonial Terracotta Roof Tiles
  const [roofCanvas, roofCtx] = makeCanvas(128, 128);
  roofCtx.fillStyle = '#9a3f26';
  roofCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    roofCtx.fillStyle = y % 32 === 0 ? '#7c2e19' : '#ad4a2d';
    roofCtx.fillRect(0, y, 128, 13);
    roofCtx.fillStyle = 'rgba(0,0,0,0.24)';
    roofCtx.fillRect(0, y + 13, 128, 3);
    for (let x = 0; x < 128; x += 16) {
      roofCtx.fillStyle = 'rgba(255,210,170,0.10)';
      roofCtx.fillRect(x + 3, y + 2, 8, 10);
      roofCtx.fillStyle = 'rgba(0,0,0,0.22)';
      roofCtx.fillRect(x, y, 2, 16);
    }
  }
  const terracottaRoof = register(roofCanvas, 3, 2);

  // 2. Country Plaster Wall
  const [wallCanvas, wallCtx] = makeCanvas(128, 128);
  wallCtx.fillStyle = '#f6efe4';
  wallCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) {
    wallCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.07)';
    wallCtx.fillRect((i * 47) % 128, (i * 83) % 128, 3, 2);
  }
  const housePlaster = register(wallCanvas, 1, 1);

  // 3. Rich Mata Atlântica Night Forest Floor
  const [groundCanvas, groundCtx] = makeCanvas(256, 256);
  groundCtx.fillStyle = '#ffffff';
  groundCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const shade =
      i % 4 === 0
        ? 'rgba(10, 32, 18, 0.18)'
        : i % 4 === 1
          ? 'rgba(42, 92, 54, 0.14)'
          : i % 4 === 2
            ? 'rgba(20, 48, 28, 0.14)'
            : 'rgba(18, 24, 22, 0.10)';
    groundCtx.fillStyle = shade;
    groundCtx.fillRect((i * 73) % 256, (i * 139) % 256, 3, 3);
  }
  const forestGround = register(groundCanvas, 48, 48);

  // 4. Organic Tree Bark Texture
  const [barkCanvas, barkCtx] = makeCanvas(128, 128);
  barkCtx.fillStyle = '#4a3222';
  barkCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    barkCtx.fillStyle = x % 12 === 0 ? 'rgba(24, 14, 8, 0.45)' : 'rgba(110, 82, 58, 0.25)';
    barkCtx.fillRect(x, 0, 3, 128);
  }
  for (let i = 0; i < 240; i++) {
    barkCtx.fillStyle = 'rgba(20, 12, 6, 0.28)';
    barkCtx.fillRect((i * 37) % 128, (i * 61) % 128, 2, 10);
  }
  const bark = register(barkCanvas, 1, 3);

  // 5. Leaf-Cluster Foliage Texture
  const [leafCanvas, leafCtx] = makeCanvas(128, 128);
  leafCtx.fillStyle = '#d8f3dc';
  leafCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 360; i++) {
    const lx = (i * 59) % 128;
    const ly = (i * 97) % 128;
    const r = 4 + (i % 6);
    leafCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(16, 62, 34, 0.34)'
        : i % 3 === 1
          ? 'rgba(52, 125, 74, 0.24)'
          : 'rgba(180, 235, 195, 0.16)';
    leafCtx.beginPath();
    leafCtx.arc(lx, ly, r, 0, Math.PI * 2);
    leafCtx.fill();
  }
  const foliage = register(leafCanvas, 2, 2);

  // 6. Red-and-White Striped Christmas Parachute Canopy
  const [paraCanvas, paraCtx] = makeCanvas(256, 128);
  const stripeCount = 12;
  const stripeW = 256 / stripeCount;
  for (let s = 0; s < stripeCount; s++) {
    paraCtx.fillStyle = s % 2 === 0 ? '#dc2626' : '#f8fafc';
    paraCtx.fillRect(s * stripeW, 0, stripeW + 1, 128);
  }
  paraCtx.fillStyle = '#fbbf24';
  paraCtx.fillRect(0, 118, 256, 10);
  const parachuteStripes = register(paraCanvas, 1, 1);

  // 7. Shimmering Golden Sky Arch Portal Ring
  const [portalCanvas, portalCtx] = makeCanvas(128, 128);
  const pGrad = portalCtx.createRadialGradient(64, 64, 24, 64, 64, 64);
  pGrad.addColorStop(0.0, 'rgba(255, 230, 120, 0)');
  pGrad.addColorStop(0.55, 'rgba(255, 220, 100, 0.28)');
  pGrad.addColorStop(0.82, 'rgba(255, 242, 175, 0.65)');
  pGrad.addColorStop(1.0, 'rgba(255, 200, 80, 0)');
  portalCtx.fillStyle = pGrad;
  portalCtx.fillRect(0, 0, 128, 128);
  const portalRing = new THREE.CanvasTexture(portalCanvas);
  portalRing.colorSpace = THREE.SRGBColorSpace;
  portalRing.needsUpdate = true;
  textures.push(portalRing);

  // 8. Soft Radial Glow
  const [glowCanvas, glowCtx] = makeCanvas(128, 128);
  const grad = glowCtx.createRadialGradient(64, 64, 1, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 244, 204, 0.85)');
  grad.addColorStop(0.55, 'rgba(255, 205, 105, 0.25)');
  grad.addColorStop(1.0, 'rgba(255, 190, 80, 0)');
  glowCtx.fillStyle = grad;
  glowCtx.fillRect(0, 0, 128, 128);
  const softGlow = new THREE.CanvasTexture(glowCanvas);
  softGlow.colorSpace = THREE.SRGBColorSpace;
  softGlow.wrapS = THREE.ClampToEdgeWrapping;
  softGlow.wrapT = THREE.ClampToEdgeWrapping;
  softGlow.needsUpdate = true;
  textures.push(softGlow);

  // 9. Warm Golden Light Pool for House Yards
  const [poolCanvas, poolCtx] = makeCanvas(256, 256);
  const poolGrad = poolCtx.createRadialGradient(128, 128, 8, 128, 128, 126);
  poolGrad.addColorStop(0.0, 'rgba(255, 218, 130, 0.86)');
  poolGrad.addColorStop(0.36, 'rgba(255, 178, 72, 0.45)');
  poolGrad.addColorStop(0.72, 'rgba(245, 138, 40, 0.15)');
  poolGrad.addColorStop(1.0, 'rgba(245, 120, 30, 0)');
  poolCtx.fillStyle = poolGrad;
  poolCtx.fillRect(0, 0, 256, 256);
  const warmGroundGlow = new THREE.CanvasTexture(poolCanvas);
  warmGroundGlow.colorSpace = THREE.SRGBColorSpace;
  warmGroundGlow.wrapS = THREE.ClampToEdgeWrapping;
  warmGroundGlow.wrapT = THREE.ClampToEdgeWrapping;
  warmGroundGlow.needsUpdate = true;
  textures.push(warmGroundGlow);

  // 10. Velvety Brazilian Summer Night Sky Dome
  const [skyCanvas, skyCtx] = makeCanvas(512, 512);
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#01040c');
  skyGrad.addColorStop(0.36, '#050c20');
  skyGrad.addColorStop(0.66, '#0b1836');
  skyGrad.addColorStop(0.84, '#132447');
  skyGrad.addColorStop(0.95, '#1e2e4f');
  skyGrad.addColorStop(1.0, '#27314a');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, 512, 512);

  skyCtx.save();
  skyCtx.translate(256, 175);
  skyCtx.rotate(-0.42);
  const mwGrad = skyCtx.createRadialGradient(0, 0, 8, 0, 0, 240);
  mwGrad.addColorStop(0, 'rgba(135, 170, 255, 0.20)');
  mwGrad.addColorStop(0.45, 'rgba(85, 125, 220, 0.08)');
  mwGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  skyCtx.scale(2.5, 0.52);
  skyCtx.fillStyle = mwGrad;
  skyCtx.beginPath();
  skyCtx.arc(0, 0, 240, 0, Math.PI * 2);
  skyCtx.fill();
  skyCtx.restore();

  const skyDome = new THREE.CanvasTexture(skyCanvas);
  skyDome.colorSpace = THREE.SRGBColorSpace;
  skyDome.wrapS = THREE.RepeatWrapping;
  skyDome.wrapT = THREE.ClampToEdgeWrapping;
  skyDome.needsUpdate = true;
  textures.push(skyDome);

  // 11. Warm Glowing Heart Sprite for Joyful Kids
  const [heartCanvas, heartCtx] = makeCanvas(64, 64);
  heartCtx.fillStyle = '#fb7185';
  heartCtx.shadowColor = '#fda4af';
  heartCtx.shadowBlur = 8;
  heartCtx.beginPath();
  heartCtx.moveTo(32, 52);
  heartCtx.bezierCurveTo(10, 38, 8, 18, 20, 14);
  heartCtx.bezierCurveTo(28, 11, 32, 20, 32, 22);
  heartCtx.bezierCurveTo(32, 20, 36, 11, 44, 14);
  heartCtx.bezierCurveTo(56, 18, 54, 38, 32, 52);
  heartCtx.fill();
  const heartGlow = new THREE.CanvasTexture(heartCanvas);
  heartGlow.colorSpace = THREE.SRGBColorSpace;
  heartGlow.needsUpdate = true;
  textures.push(heartGlow);

  // 12. Cozy Chimney Smoke Puff
  const [smokeCanvas, smokeCtx] = makeCanvas(64, 64);
  const sGrad = smokeCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(226, 232, 240, 0.55)');
  sGrad.addColorStop(0.55, 'rgba(148, 163, 184, 0.22)');
  sGrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
  smokeCtx.fillStyle = sGrad;
  smokeCtx.fillRect(0, 0, 64, 64);
  const smokePuff = new THREE.CanvasTexture(smokeCanvas);
  smokePuff.colorSpace = THREE.SRGBColorSpace;
  smokePuff.needsUpdate = true;
  textures.push(smokePuff);

  // 13. Vertically Fluted Granite ("Caneluras") for Pico das Agulhas Negras
  const [graniteCanvas, graniteCtx] = makeCanvas(256, 256);
  graniteCtx.fillStyle = '#73767d';
  graniteCtx.fillRect(0, 0, 256, 256);

  // Deep vertical erosion channels (caneluras) & sunlit weathered granite ribs
  for (let x = 0; x < 256; x += 4) {
    const wave = Math.sin(x * 0.28) + Math.cos(x * 0.67) * 0.55;
    if (wave < -0.35) {
      graniteCtx.fillStyle = 'rgba(14, 17, 24, 0.68)';
      graniteCtx.fillRect(x, 0, 3, 256);
    } else if (wave > 0.38) {
      graniteCtx.fillStyle = 'rgba(214, 200, 174, 0.36)';
      graniteCtx.fillRect(x, 0, 3, 256);
    } else {
      graniteCtx.fillStyle = 'rgba(42, 47, 58, 0.25)';
      graniteCtx.fillRect(x, 0, 2, 256);
    }
  }

  // Diagonal rock fractures & horizontal stratification joints
  graniteCtx.strokeStyle = 'rgba(12, 15, 22, 0.45)';
  graniteCtx.lineWidth = 2;
  for (let f = 0; f < 22; f++) {
    const fy = (f * 53) % 256;
    const fx = (f * 89) % 256;
    graniteCtx.beginPath();
    graniteCtx.moveTo(fx, fy);
    graniteCtx.lineTo(fx + 28 + (f % 18), fy + 16 + (f % 12));
    graniteCtx.stroke();
  }

  // Granite mineral speckle & lichen variation
  for (let i = 0; i < 2400; i++) {
    const gx = (i * 73) % 256;
    const gy = (i * 139) % 256;
    graniteCtx.fillStyle =
      i % 5 === 0
        ? 'rgba(220, 212, 196, 0.16)'
        : i % 5 === 1
          ? 'rgba(18, 22, 30, 0.28)'
          : i % 11 === 0
            ? 'rgba(72, 92, 58, 0.18)'
            : 'rgba(98, 102, 110, 0.16)';
    graniteCtx.fillRect(gx, gy, 2, 3 + (i % 4));
  }
  const agulhasGranite = register(graniteCanvas, 2, 3);

  return {
    terracottaRoof,
    housePlaster,
    forestGround,
    bark,
    foliage,
    parachuteStripes,
    portalRing,
    softGlow,
    warmGroundGlow,
    skyDome,
    heartGlow,
    smokePuff,
    agulhasGranite,
    dispose: () => textures.forEach((t) => t.dispose()),
  };
}
