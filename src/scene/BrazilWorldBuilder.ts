import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CollectibleStar, DeliveryRecord, FlightEvent, HouseTarget, StarRing, WishType, WorldLandmark } from '../types/game';
import { ProceduralTextureSet } from './ProceduralMaterials';
import { ChristmasAssetBundle } from './ChristmasAssetLoader';

export interface FireworkBurst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  maxAge: number;
  active: boolean;
}

interface HeartParticle {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  age: number;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
}

interface GlbYardCharacter {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  idleAction: THREE.AnimationAction | null;
  celebrateAction: THREE.AnimationAction | null;
  celebrating: boolean;
}

interface AnimatedHouseRig {
  house: HouseTarget;
  houseGroup: THREE.Group;
  kids: Array<{
    group: THREE.Group;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    phase: number;
    homeX: number;
    homeZ: number;
    porchX: number;
    porchZ: number;
    baseY: number;
  }>;
  glbChar: GlbYardCharacter | null;
  piscaBulbs: THREE.Mesh[];
  floatingGiftIcon: THREE.Group;
  smokePuffs: Array<{ sprite: THREE.Sprite; phase: number }>;
  heartBurstPool: HeartParticle[];
  skyLantern: THREE.Group;
  lanternAge: number;
  joyTriggered: boolean;
}

export interface BrazilWorld {
  root: THREE.Group;
  circuitCurve: THREE.CatmullRomCurve3;
  circuitPoints: THREE.Vector3[];
  houses: HouseTarget[];
  landmarks: WorldLandmark[];
  starRings: StarRing[];
  collectibleStars: CollectibleStar[];
  attachExternalWorldAssets: (assets: ChristmasAssetBundle) => void;
  applyReplayDelivery: (houseId: number, isPerfect: boolean) => void;
  syncReplayState: (
    flightTime: number,
    deliveries: DeliveryRecord[],
    events: FlightEvent[],
    isJumpCut: boolean
  ) => void;
  setStudioShadowMode: (enabled: boolean) => void;
  setPerformanceMode: (enabled: boolean) => void;
  setFreeFlightVisuals: (enabled: boolean) => void;
  setHighlightedRingId: (ringId: number | null) => void;
  getTerrainHeight: (x: number, z: number) => number;
  spawnFirework: (pos: THREE.Vector3, colorHex?: number) => void;
  update: (time: number, dt: number, sleighPos?: THREE.Vector3, replayHighDetail?: boolean) => void;
  resetTargets: () => void;
  dispose: () => void;
}

interface KidSpec {
  kidName: string;
  neighborhood: string;
  sector: string;
  wish: string;
  wishType: WishType;
  reactionLine: string;
}

const KIDS_DATA: KidSpec[] = [
  {
    kidName: 'Maria',
    neighborhood: 'Penedo',
    sector: 'Penedo & Encosta',
    wish: 'Violão de Natal',
    wishType: 'guitar',
    reactionLine: 'Ebaaa! Meu violão! Vou tocar hoje mesmo!',
  },
  {
    kidName: 'João',
    neighborhood: 'Itatiaia',
    sector: 'Penedo & Encosta',
    wish: 'Bola de Futebol',
    wishType: 'ball',
    reactionLine: 'Golaço! Obrigado, Papai Noel!',
  },
  {
    kidName: 'Alice',
    neighborhood: 'Vale dos Reis',
    sector: 'Penedo & Encosta',
    wish: 'Ursinho de Pelúcia',
    wishType: 'teddy',
    reactionLine: 'Que fofinho!! Feliz Natal!',
  },
  {
    kidName: 'Heitor',
    neighborhood: 'Jardim Martinelli',
    sector: 'Vale do Paraíba',
    wish: 'Foguete Espacial',
    wishType: 'rocket',
    reactionLine: 'Uau! Rumo às estrelas! Obrigado!',
  },
  {
    kidName: 'Pedro',
    neighborhood: 'Resende',
    sector: 'Vale do Paraíba',
    wish: 'Bicicleta Nova',
    wishType: 'bike',
    reactionLine: 'Minha bike chegou! Valeu, Joulupukki!',
  },
  {
    kidName: 'Helena',
    neighborhood: 'Quatis',
    sector: 'Vale do Paraíba',
    wish: 'Kit de Pintura',
    wishType: 'paint',
    reactionLine: 'Vou pintar toda a serra! Obrigada!',
  },
  {
    kidName: 'Lucas',
    neighborhood: 'Porto Real',
    sector: 'Vale do Paraíba',
    wish: 'Livro de Aventuras',
    wishType: 'book',
    reactionLine: 'Demais! Eu queria muito esse livro!',
  },
  {
    kidName: 'Davi',
    neighborhood: 'Cidade Alegria',
    sector: 'Vale do Paraíba',
    wish: 'Bola Oficial',
    wishType: 'ball',
    reactionLine: 'Alegria total! Obrigado, Papai Noel!',
  },
  {
    kidName: 'Manuela',
    neighborhood: 'Jambeiro',
    sector: 'Encosta da Serra',
    wish: 'Ursinho Dourado',
    wishType: 'teddy',
    reactionLine: 'Amei meu ursinho! Feliz Natal!',
  },
  {
    kidName: 'Laura',
    neighborhood: 'Engenheiro Passos',
    sector: 'Alta Serra da Mantiqueira',
    wish: 'Aquarela Mágica',
    wishType: 'paint',
    reactionLine: 'Que presente lindo! Obrigada!',
  },
  {
    kidName: 'Bernardo',
    neighborhood: 'Fazenda da Serra',
    sector: 'Alta Serra da Mantiqueira',
    wish: 'Atlas das Estrelas',
    wishType: 'book',
    reactionLine: 'Incrível! Vou estudar todo o céu!',
  },
  {
    kidName: 'Gabriel',
    neighborhood: 'Capelinha',
    sector: 'Alta Serra da Mantiqueira',
    wish: 'Foguete Lunar',
    wishType: 'rocket',
    reactionLine: 'Sensacional! Obrigado, Papai Noel!',
  },
  {
    kidName: 'Valentina',
    neighborhood: 'Serrinha',
    sector: 'Alta Serra da Mantiqueira',
    wish: 'Violão Acústico',
    wishType: 'guitar',
    reactionLine: 'O som da serra ficou mais feliz!',
  },
  {
    kidName: 'Sofia',
    neighborhood: 'Visconde de Mauá',
    sector: 'Alta Serra da Mantiqueira',
    wish: 'Bicicleta da Serra',
    wishType: 'bike',
    reactionLine: 'Ebaaa! Melhor Natal da minha vida!',
  },
];

function getRiverZ(x: number): number {
  const dx = x - 110;
  return 95 + Math.sin(dx * 0.0048) * 150 + Math.sin(dx * 0.0115) * 38;
}

function getRiverSlope(x: number): number {
  const dx = x - 110;
  return Math.cos(dx * 0.0048) * 150 * 0.0048 + Math.cos(dx * 0.0115) * 38 * 0.0115;
}

export function getRiverDistance(x: number, z: number): number {
  const rz = getRiverZ(x);
  const slope = getRiverSlope(x);
  return Math.abs(z - rz) / Math.sqrt(1 + slope * slope);
}

export function getMantiqueiraHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);
  const valleyRing = Math.exp(-Math.pow((distFromCenter - 335) / 145, 2));
  const outerRidges = Math.max(0, (distFromCenter - 455) / 210);

  const rollingHills =
    Math.sin(x * 0.0085 + 0.4) * Math.cos(z * 0.0085 - 0.3) * 22 +
    Math.sin(x * 0.019 - z * 0.014) * 10.5 +
    Math.cos(x * 0.036 + z * 0.032) * 3.4;

  // Central mountain massif & Pico das Agulhas Negras landmark silhouette
  const centerPeak = Math.exp(-Math.pow(distFromCenter / 120, 2)) * 46;
  const agulhasDist = Math.hypot(x + 95, z + 150);
  const agulhasMassif = Math.exp(-Math.pow(agulhasDist / 92, 2)) * 78;

  const ridgeLift = outerRidges * outerRidges * 62;
  const rawBase = 7.2 + centerPeak + agulhasMassif + ridgeLift + rollingHills * (1 - valleyRing * 0.45);

  // Carve winding Rio das Pedras riverbed seamlessly through the valley
  const dRiver = getRiverDistance(x, z);
  if (dRiver < 60) {
    const u = Math.max(0, (dRiver - 16) / 44);
    const smooth = u * u * (3 - 2 * u);
    const riverBedY = 1.65 + Math.min(3.1, dRiver * 0.145);
    return Math.max(0.8, riverBedY + (rawBase - riverBedY) * smooth);
  }

  return Math.max(0.8, rawBase);
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (!nonIdx.attributes.uv) {
      const count = nonIdx.attributes.position.count;
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!nonIdx.attributes.normal) {
      nonIdx.computeVertexNormals();
    }
    return nonIdx;
  });
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((n) => n.dispose());
  return merged;
}

function createFivePointStarShape(outerR: number, innerR: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const sx = Math.cos(angle) * r;
    const sy = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  }
  shape.closePath();
  return shape;
}

export function buildBrazilChristmasWorld(textures: ProceduralTextureSet): BrazilWorld {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const foliageTime = { value: 0 };

  // ---------------------------------------------------------------------------
  // 1. STARRY SUMMER NIGHT SKY, CRUZEIRO DO SUL, MOON & SHOOTING STARS
  // ---------------------------------------------------------------------------
  const skyGeo = trackGeo(new THREE.SphereGeometry(1320, 32, 24));
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.skyDome,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  root.add(new THREE.Mesh(skyGeo, skyMat));

  const STAR_COUNT = 4200;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  const starPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xfff1c9),
    new THREE.Color(0xcce4ff),
    new THREE.Color(0xffd6a5),
  ];

  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.05 + Math.random() * 0.95);
    const r = 1140 + Math.random() * 75;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const c = starPalette[i % starPalette.length];
    const bright = 0.6 + Math.random() * 0.4;
    starCol[i * 3] = c.r * bright;
    starCol[i * 3 + 1] = c.g * bright;
    starCol[i * 3 + 2] = c.b * bright;
  }

  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      size: 3.6,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      fog: false,
      sizeAttenuation: true,
    })
  );
  root.add(new THREE.Points(starGeo, starMat));

  // Cruzeiro do Sul (Southern Cross)
  const crossGroup = new THREE.Group();
  crossGroup.position.set(-220, 440, -820);
  const crossCoords: Array<[number, number, number, number]> = [
    [0, 46, 0, 2.2],
    [0, -48, 0, 2.6],
    [-32, 8, 0, 2.0],
    [30, 14, 0, 1.8],
    [12, -12, 0, 1.3],
  ];
  for (const [cx, cy, cz, scale] of crossCoords) {
    const sprite = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: textures.softGlow,
          color: 0xeaf4ff,
          transparent: true,
          blending: THREE.AdditiveBlending,
          fog: false,
        })
      )
    );
    sprite.position.set(cx, cy, cz);
    sprite.scale.set(16 * scale, 16 * scale, 1);
    crossGroup.add(sprite);
  }
  root.add(crossGroup);

  // Full Tropical Summer Moon
  const moonGroup = new THREE.Group();
  moonGroup.position.set(420, 360, -760);
  const moonMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(34, 24, 20)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xfff6dd, fog: false }))
  );
  const moonHalo = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: textures.softGlow,
        color: 0xffdfa8,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  moonHalo.scale.set(210, 210, 1);
  moonGroup.add(moonMesh, moonHalo);
  root.add(moonGroup);

  // Shooting Star Streak (Estrela Cadente)
  const shootingStarGroup = new THREE.Group();
  const ssHead = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: textures.softGlow,
        color: 0xfff8dc,
        transparent: true,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  ssHead.scale.set(18, 18, 1);
  const ssTail = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(1.4, 34, 6)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  ssTail.rotation.z = Math.PI / 2;
  ssTail.position.x = -17;
  shootingStarGroup.add(ssHead, ssTail);
  shootingStarGroup.visible = false;
  root.add(shootingStarGroup);

  let ssCooldown = 3.5;
  let ssAge = 0;
  let ssActive = false;
  const ssStart = new THREE.Vector3();
  const ssDir = new THREE.Vector3();

  // ---------------------------------------------------------------------------
  // 2. EXPANDED SERRA DA MANTIQUEIRA TERRAIN, AGULHAS NEGRAS PEAK & LAKE
  // ---------------------------------------------------------------------------
  const TERRAIN_SIZE = 1850;
  const TERRAIN_SEGS = 112;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGS, TERRAIN_SEGS));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const colLowValley = new THREE.Color(0x0b2216);
  const colMidForest = new THREE.Color(0x133923);
  const colSlopeGrass = new THREE.Color(0x1b472b);
  const colGraniteRidge = new THREE.Color(0x364154);
  const _tmpCol = new THREE.Color();

  const colRiverBank = new THREE.Color(0x212c2a);
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = getMantiqueiraHeight(vx, vz);
    posAttr.setY(i, vy);

    if (vy < 14) {
      _tmpCol.lerpColors(colLowValley, colMidForest, THREE.MathUtils.clamp((vy - 2) / 12, 0, 1));
    } else if (vy < 38) {
      _tmpCol.lerpColors(colMidForest, colSlopeGrass, (vy - 14) / 24);
    } else {
      _tmpCol.lerpColors(colSlopeGrass, colGraniteRidge, THREE.MathUtils.clamp((vy - 38) / 38, 0, 1));
    }
    const dRiv = getRiverDistance(vx, vz);
    if (dRiv < 28 && vy < 6.2) {
      const bankMix = 1 - THREE.MathUtils.clamp((dRiv - 16) / 12, 0, 1);
      _tmpCol.lerp(colRiverBank, bankMix * 0.85);
    }
    colors[i * 3] = _tmpCol.r;
    colors[i * 3 + 1] = _tmpCol.g;
    colors[i * 3 + 2] = _tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.forestGround,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  root.add(terrainMesh);

  // Iconic Vertically Fluted Granite Massif: Pico das Agulhas Negras (-95, -150)
  // Modeled as 3 serrated clusters of tightly packed fluted spires ("caneluras") + alpine boulders/scrub
  const peakCenterX = -95;
  const peakCenterZ = -150;
  const peakRotY = -0.35;
  const cosPeak = Math.cos(peakRotY);
  const sinPeak = Math.sin(peakRotY);

  const makeFlutedPinnacle = (
    rTop: number,
    rBot: number,
    height: number,
    worldX: number,
    worldYBase: number,
    worldZ: number,
    seed: number,
    tiltX: number,
    tiltZ: number,
    isCrown = true
  ): THREE.BufferGeometry => {
    const geo = new THREE.CylinderGeometry(rTop, rBot, height, 12, 8, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);

    const colCrevice = new THREE.Color(0x28303d);
    const colGranite = new THREE.Color(0x888378);
    const colMossBase = new THREE.Color(0x2d3a2c);
    const colSummit = new THREE.Color(0xa69d8e);
    const tmpC = new THREE.Color();

    const slantA = Math.sin(seed * 2.13) * 0.24;
    const slantB = Math.cos(seed * 3.47) * 0.24;

    for (let vi = 0; vi < pos.count; vi++) {
      let x = pos.getX(vi);
      let y = pos.getY(vi);
      let z = pos.getZ(vi);

      const hNorm = THREE.MathUtils.clamp((y + height * 0.5) / height, 0, 1);
      const radial = Math.hypot(x, z);
      const angle = Math.atan2(z, x);

      // Vertical 3D flutes ("caneluras") & jagged rock ribs
      const flute =
        Math.sin(angle * 7 + seed * 1.9) * 0.16 +
        Math.cos(angle * 11 - seed * 2.7) * 0.08 +
        Math.sin(angle * 3 + seed) * 0.1;
      const taperBulge = 1 + Math.sin(hNorm * Math.PI) * 0.12;
      const radFactor = Math.max(0.45, (1 + flute * (0.45 + 0.55 * hNorm)) * taperBulge);

      if (radial > 0.001) {
        x *= radFactor;
        z *= radFactor;
      }

      // Craggy beveled/broken summit teeth rather than flat geometric cylinder caps
      if (hNorm > 0.72) {
        const topFactor = (hNorm - 0.72) / 0.28;
        const capStep = (x * slantA + z * slantB) * topFactor * 1.45;
        const tooth = Math.sin(angle * 4 + seed * 3.1) * 1.4 * topFactor;
        y += capStep + tooth;
      }

      pos.setXYZ(vi, x, y, z);

      // Per-vertex granite shading: dark vertical crevices & mossy base, weathered sunlit ridges above
      const ridgeBright = THREE.MathUtils.clamp(0.5 + flute * 1.9, 0, 1);
      tmpC.lerpColors(colCrevice, colGranite, ridgeBright);
      if (hNorm < 0.28) {
        tmpC.lerp(colMossBase, (1 - hNorm / 0.28) * 0.65);
      } else if (hNorm > 0.75 && isCrown) {
        tmpC.lerp(colSummit, ((hNorm - 0.75) / 0.25) * 0.45 * ridgeBright);
      }
      cols[vi * 3] = tmpC.r;
      cols[vi * 3 + 1] = tmpC.g;
      cols[vi * 3 + 2] = tmpC.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.rotateX(tiltX);
    geo.rotateZ(tiltZ);
    geo.rotateY(seed * 0.7);
    geo.translate(worldX, worldYBase + height * 0.5, worldZ);
    geo.computeVertexNormals();
    return geo;
  };

  const agulhasParts: THREE.BufferGeometry[] = [];
  const addMassifCluster = (
    localCx: number,
    localCz: number,
    count: number,
    spreadX: number,
    spreadZ: number,
    minH: number,
    maxH: number,
    seedBase: number,
    isCrown: boolean
  ) => {
    for (let p = 0; p < count; p++) {
      const s1 = Math.sin((p + seedBase) * 17.31 + 3.1) * 43758.5453;
      const s2 = Math.sin((p + seedBase) * 53.79 + 7.4) * 29432.1234;
      const s3 = Math.sin((p + seedBase) * 91.13 + 1.9) * 19283.4512;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);

      const lx = localCx + (r1 - 0.5) * 2 * spreadX;
      const lz = localCz + (r2 - 0.5) * 2 * spreadZ;
      const wx = peakCenterX + lx * cosPeak - lz * sinPeak;
      const wz = peakCenterZ + lx * sinPeak + lz * cosPeak;

      const distNorm = Math.hypot((lx - localCx) / spreadX, (lz - localCz) / spreadZ);
      const height = THREE.MathUtils.lerp(maxH, minH, Math.min(1, distNorm * 0.85)) * (0.88 + r3 * 0.24);
      const rBot = 4.6 + r2 * 4.4 + (1 - Math.min(1, distNorm)) * 2.6;
      const rTop = rBot * (0.28 + r1 * 0.26);
      const baseGroundY = getMantiqueiraHeight(wx, wz) - 12;

      agulhasParts.push(
        makeFlutedPinnacle(
          rTop,
          rBot,
          height,
          wx,
          baseGroundY,
          wz,
          p + seedBase,
          (r2 - 0.5) * 0.14,
          (r1 - 0.5) * 0.14,
          isCrown
        )
      );
    }
  };

  // 1) Left Crag Cluster (steep jagged pinnacles)
  addMassifCluster(-44, 6, 14, 18, 13, 32, 52, 10, true);
  // 2) Central Main Dome (tallest tightly packed vertical granite needles)
  addMassifCluster(0, -2, 24, 24, 16, 44, 68, 100, true);
  // 3) Right Cascading Shoulder (stepped lower fluted ribs sloping down)
  addMassifCluster(42, 4, 15, 19, 14, 24, 48, 220, true);
  addMassifCluster(62, 11, 8, 13, 10, 16, 30, 310, false);

  const agulhasGeo = trackGeo(mergeParts(agulhasParts));
  const agulhasMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.agulhasGranite,
      bumpMap: textures.agulhasGranite,
      bumpScale: 2.4,
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.04,
    })
  );
  const agulhasMesh = new THREE.Mesh(agulhasGeo, agulhasMat);
  root.add(agulhasMesh);

  // High-Altitude Campos de Altitude: Alpine Granite Boulders + Scrub Tufts hugging Agulhas Base (2 draw calls)
  const ALPINE_BOULDER_COUNT = 48;
  const alpineBoulderGeo = trackGeo(new THREE.DodecahedronGeometry(2.8, 1));
  alpineBoulderGeo.scale(1.3, 0.78, 1.15);
  const alpineBoulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.agulhasGranite,
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.04,
    })
  );
  const alpineBoulders = new THREE.InstancedMesh(alpineBoulderGeo, alpineBoulderMat, ALPINE_BOULDER_COUNT);
  const abDummy = new THREE.Object3D();
  const abCol = new THREE.Color();

  for (let ab = 0; ab < ALPINE_BOULDER_COUNT; ab++) {
    const s1 = Math.sin(ab * 31.7 + 4.2) * 43758.5453;
    const s2 = Math.sin(ab * 67.3 + 9.1) * 29432.1234;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const ang = r1 * Math.PI * 2;
    const rad = 46 + r2 * 44;
    const ax = peakCenterX + Math.cos(ang) * rad;
    const az = peakCenterZ + Math.sin(ang) * rad;
    const ay = getMantiqueiraHeight(ax, az);

    abDummy.position.set(ax, ay + 0.4, az);
    abDummy.rotation.set(r1 * 0.5, r2 * Math.PI * 2, (r1 - 0.5) * 0.4);
    abDummy.scale.setScalar(0.8 + r2 * 1.45);
    abDummy.updateMatrix();
    alpineBoulders.setMatrixAt(ab, abDummy.matrix);

    abCol.setHSL(0.11, 0.08, 0.36 + (ab % 4) * 0.05);
    alpineBoulders.setColorAt(ab, abCol);
  }
  alpineBoulders.computeBoundingSphere();
  root.add(alpineBoulders);

  const ALPINE_SCRUB_COUNT = 60;
  const scrubParts: THREE.BufferGeometry[] = [];
  for (let sb = 0; sb < 5; sb++) {
    const sa = (sb / 5) * Math.PI * 2;
    const blade = new THREE.ConeGeometry(0.42, 2.1, 4);
    blade.rotateZ(-0.38);
    blade.rotateY(sa);
    blade.translate(Math.cos(sa) * 0.45, 0.9, Math.sin(sa) * 0.45);
    scrubParts.push(blade);
  }
  const alpineScrubGeo = trackGeo(mergeParts(scrubParts));
  const alpineScrubMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4d24, roughness: 0.88 }));
  const alpineScrubs = new THREE.InstancedMesh(alpineScrubGeo, alpineScrubMat, ALPINE_SCRUB_COUNT);

  for (let as = 0; as < ALPINE_SCRUB_COUNT; as++) {
    const s1 = Math.sin(as * 43.9 + 1.8) * 43758.5453;
    const s2 = Math.sin(as * 89.2 + 5.3) * 29432.1234;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const ang = r1 * Math.PI * 2;
    const rad = 52 + r2 * 40;
    const sx = peakCenterX + Math.cos(ang) * rad;
    const sz = peakCenterZ + Math.sin(ang) * rad;
    const sy = getMantiqueiraHeight(sx, sz);

    abDummy.position.set(sx, sy - 0.1, sz);
    abDummy.rotation.set(0, r2 * Math.PI * 2, 0);
    abDummy.scale.setScalar(0.95 + r1 * 0.9);
    abDummy.updateMatrix();
    alpineScrubs.setMatrixAt(as, abDummy.matrix);
  }
  alpineScrubs.computeBoundingSphere();
  root.add(alpineScrubs);

  // Winding Rocky River Ribbon ("Rio das Pedras") + Moonlit Lagoon (1 draw call!)
  const RIVER_SEGS = 140;
  const RIVER_HALF_W = 25;
  const riverPositions = new Float32Array((RIVER_SEGS + 1) * 2 * 3);
  const riverUvs = new Float32Array((RIVER_SEGS + 1) * 2 * 2);
  const riverIndices: number[] = [];

  for (let s = 0; s <= RIVER_SEGS; s++) {
    const frac = s / RIVER_SEGS;
    const rx = -900 + frac * 1800;
    const rz = getRiverZ(rx);
    const slope = getRiverSlope(rx);
    const invLen = 1 / Math.sqrt(1 + slope * slope);
    const nx = -slope * invLen;
    const nz = 1 * invLen;

    const vIdx = s * 2;
    riverPositions[vIdx * 3] = rx - nx * RIVER_HALF_W;
    riverPositions[vIdx * 3 + 1] = 4.65;
    riverPositions[vIdx * 3 + 2] = rz - nz * RIVER_HALF_W;

    riverPositions[(vIdx + 1) * 3] = rx + nx * RIVER_HALF_W;
    riverPositions[(vIdx + 1) * 3 + 1] = 4.65;
    riverPositions[(vIdx + 1) * 3 + 2] = rz + nz * RIVER_HALF_W;

    riverUvs[vIdx * 2] = 0;
    riverUvs[vIdx * 2 + 1] = frac * 42;
    riverUvs[(vIdx + 1) * 2] = 1;
    riverUvs[(vIdx + 1) * 2 + 1] = frac * 42;

    if (s < RIVER_SEGS) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      riverIndices.push(a, b, c, b, d, c);
    }
  }
  const riverGeo = trackGeo(new THREE.BufferGeometry());
  riverGeo.setAttribute('position', new THREE.BufferAttribute(riverPositions, 3));
  riverGeo.setAttribute('uv', new THREE.BufferAttribute(riverUvs, 2));
  riverGeo.setIndex(riverIndices);
  riverGeo.computeVertexNormals();

  const riverWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0a2744,
      roughness: 0.08,
      metalness: 0.88,
      emissive: 0x0f3254,
      emissiveIntensity: 0.35,
    })
  );
  // Cachoeira Véu de Prata nas Agulhas Negras (cascading terraced waterfall + animated mist, 2 draw calls)
  const wfCols = 10;
  const wfRows = 28;
  const wfPositions = new Float32Array((wfCols + 1) * (wfRows + 1) * 3);
  const wfUvs = new Float32Array((wfCols + 1) * (wfRows + 1) * 2);
  const wfIndices: number[] = [];

  const wfStartX = -68;
  const wfStartZ = -108;
  const wfEndX = -32;
  const wfEndZ = -62;
  const wfDx = wfEndX - wfStartX;
  const wfDz = wfEndZ - wfStartZ;
  const wfLen = Math.hypot(wfDx, wfDz);
  const wfPerpX = -wfDz / wfLen;
  const wfPerpZ = wfDx / wfLen;

  for (let r = 0; r <= wfRows; r++) {
    const v = r / wfRows;
    const cx = wfStartX + wfDx * v;
    const cz = wfStartZ + wfDz * v;
    const width = 4.2 + v * 7.8;
    // Create 3 rocky waterfall drops along the flank
    const terraceDrop = Math.sin(v * Math.PI * 3) * 1.4;
    const baseTerrain = getMantiqueiraHeight(cx, cz);
    const cy = Math.max(12, baseTerrain + 2.2 - v * 1.8 + terraceDrop);

    for (let c = 0; c <= wfCols; c++) {
      const u = c / wfCols;
      const offset = (u - 0.5) * width;
      const idx = r * (wfCols + 1) + c;
      const edgeDip = Math.pow(Math.abs(u - 0.5) * 2, 2) * 0.85;
      wfPositions[idx * 3] = cx + wfPerpX * offset;
      wfPositions[idx * 3 + 1] = cy - edgeDip;
      wfPositions[idx * 3 + 2] = cz + wfPerpZ * offset;
      wfUvs[idx * 2] = u;
      wfUvs[idx * 2 + 1] = v * 5.0;

      if (r < wfRows && c < wfCols) {
        const a = idx;
        const b = idx + 1;
        const d = idx + (wfCols + 1);
        const e = d + 1;
        wfIndices.push(a, d, b, b, d, e);
      }
    }
  }
  const waterfallGeo = trackGeo(new THREE.BufferGeometry());
  waterfallGeo.setAttribute('position', new THREE.BufferAttribute(wfPositions, 3));
  waterfallGeo.setAttribute('uv', new THREE.BufferAttribute(wfUvs, 2));
  waterfallGeo.setIndex(wfIndices);
  waterfallGeo.computeVertexNormals();

  const waterfallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    })
  );
  waterfallMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = foliageTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec2 vWfUv;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vWfUv = uv;
         transformed.y += sin(uv.y * 6.0 - uTime * 8.0 + uv.x * 4.0) * 0.22;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec2 vWfUv;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float stream1 = sin(vWfUv.x * 22.0 + sin(vWfUv.y * 3.0 - uTime * 7.5)) * 0.5 + 0.5;
         float stream2 = sin(vWfUv.y * 10.0 - uTime * 11.5) * 0.5 + 0.5;
         float foam = smoothstep(0.55, 0.98, stream1 * 0.65 + stream2 * 0.55);
         float baseFoam = smoothstep(3.8, 5.0, vWfUv.y);
         totalEmissiveRadiance += vec3(0.75, 0.92, 1.0) * (foam * 0.7 + baseFoam * 0.85);`
      );
  };
  root.add(new THREE.Mesh(waterfallGeo, waterfallMat));

  // Waterfall plunge mist puffs
  const wfMistSprites: Array<{ sprite: THREE.Sprite; phase: number; baseY: number }> = [];
  const wfBaseY = getMantiqueiraHeight(wfEndX, wfEndZ) + 2.5;
  for (let wm = 0; wm < 5; wm++) {
    const sp = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: textures.smokePuff,
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    sp.position.set(wfEndX + (wm - 2) * 3.2, wfBaseY, wfEndZ + ((wm % 2) - 0.5) * 3.0);
    sp.scale.set(9, 7, 1);
    root.add(sp);
    wfMistSprites.push({ sprite: sp, phase: wm * 1.3, baseY: wfBaseY });
  }

  riverWaterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = foliageTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec2 vRiverUv;\nvarying vec3 vWorldPos;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vRiverUv = uv;
         transformed.y += sin(position.x * 0.24 + uTime * 2.1) * 0.08 + cos(position.z * 0.26 + uTime * 1.7) * 0.08;
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         vWorldPos = wp.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec2 vRiverUv;\nvarying vec3 vWorldPos;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float ripple = sin(vRiverUv.y * 28.0 - uTime * 4.2 + sin(vRiverUv.x * 12.0) * 2.4);
         float shimmer = smoothstep(0.68, 0.99, ripple) * (0.35 + 0.65 * sin(vRiverUv.x * 3.14159));
         // Shimmering Moonlight Reflection Path aligned with the full moon (420, 360, -760)
         vec3 moonDir = normalize(vec3(420.0, 360.0, -760.0));
         vec3 viewDir = normalize(cameraPosition - vWorldPos);
         vec3 waveN = normalize(vec3(sin(vWorldPos.x * 0.45 + uTime * 2.6) * 0.16, 1.0, cos(vWorldPos.z * 0.42 - uTime * 2.2) * 0.16));
         vec3 halfV = normalize(moonDir + viewDir);
         float moonSpec = pow(max(dot(waveN, halfV), 0.0), 42.0);
         totalEmissiveRadiance += vec3(0.45, 0.72, 0.95) * shimmer * 0.55 + vec3(1.0, 0.92, 0.72) * moonSpec * 1.35;`
      );
  };
  const riverMesh = new THREE.Mesh(riverGeo, riverWaterMat);
  root.add(riverMesh);

  // Moonlit Lagoon Basin under the Bridge
  const lakeGeo = trackGeo(new THREE.CircleGeometry(46, 36));
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMesh = new THREE.Mesh(lakeGeo, riverWaterMat);
  lakeMesh.position.set(110, 4.63, 95);
  root.add(lakeMesh);

  // 210 Instanced Mossy & Wet River Boulders + 95 Animated Foam Ripples (2 draw calls!)
  const BOULDER_COUNT = 210;
  const FOAM_COUNT = 95;
  const boulderGeo = trackGeo(new THREE.DodecahedronGeometry(1.5, 1));
  boulderGeo.scale(1.35, 0.72, 1.15);
  const boulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const riverBoulders = new THREE.InstancedMesh(boulderGeo, boulderMat, BOULDER_COUNT);
  const bDummy = new THREE.Object3D();
  const bColor = new THREE.Color();

  const foamRingGeo = trackGeo(new THREE.RingGeometry(1.35, 2.35, 14));
  foamRingGeo.rotateX(-Math.PI / 2);
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  foamMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = foliageTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float pulse = 1.0 + 0.16 * sin(uTime * 3.4 + position.x * 2.0 + position.z * 2.0);
         transformed.xz *= pulse;`
      );
  };
  const foamRings = new THREE.InstancedMesh(foamRingGeo, foamMat, FOAM_COUNT);

  let foamIdx = 0;
  for (let b = 0; b < BOULDER_COUNT; b++) {
    const s1 = Math.sin(b * 23.14 + 5.7) * 43758.5453;
    const s2 = Math.sin(b * 79.31 + 2.1) * 29432.1234;
    const s3 = Math.sin(b * 41.73 + 9.3) * 19283.4512;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);

    const bx = -760 + r1 * 1520;
    const rz = getRiverZ(bx);
    const slope = getRiverSlope(bx);
    const invLen = 1 / Math.sqrt(1 + slope * slope);
    const nx = -slope * invLen;
    const nz = 1 * invLen;

    // 45% mid-stream stepping boulders, 55% bankside clusters
    const isMidStream = b % 9 < 4;
    const lateral = isMidStream ? (r2 - 0.5) * 30 : (b % 2 === 0 ? 1 : -1) * (15 + r2 * 9.5);
    const px = bx + nx * lateral;
    const pz = rz + nz * lateral;
    const scale = isMidStream ? 0.85 + r3 * 1.45 : 1.0 + r3 * 1.85;
    const py = isMidStream ? 4.35 + r3 * 0.45 : getMantiqueiraHeight(px, pz) + 0.15;

    bDummy.position.set(px, py, pz);
    bDummy.rotation.set(r1 * 0.5, r2 * Math.PI * 2, r3 * 0.4);
    bDummy.scale.set(scale * (0.9 + r1 * 0.4), scale * (0.7 + r2 * 0.5), scale * (0.9 + r3 * 0.4));
    bDummy.updateMatrix();
    riverBoulders.setMatrixAt(b, bDummy.matrix);

    if (b % 3 === 0) bColor.setHex(0x364a3b); // mossy river granite
    else if (b % 3 === 1) bColor.setHex(0x2d3542); // dark wet stone
    else bColor.setHex(0x475263); // moonlit slate boulder
    riverBoulders.setColorAt(b, bColor);

    if (isMidStream && foamIdx < FOAM_COUNT) {
      bDummy.position.set(px, 4.72, pz);
      bDummy.rotation.set(0, r2 * Math.PI * 2, 0);
      bDummy.scale.setScalar(scale * 0.95);
      bDummy.updateMatrix();
      foamRings.setMatrixAt(foamIdx, bDummy.matrix);
      foamIdx++;
    }
  }
  foamRings.count = foamIdx;
  riverBoulders.computeBoundingSphere();
  foamRings.computeBoundingSphere();
  root.add(riverBoulders, foamRings);

  // Illuminated Wooden Bridge spanning Perpendicularly across Rio das Pedras!
  const timberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x452412, roughness: 0.85 }));
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(110, 8.2, 95);
  bridgeGroup.rotation.y = Math.atan2(-1, -getRiverSlope(110));
  const bridgeDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(72, 0.8, 6.4)), timberMat);
  bridgeGroup.add(bridgeDeck);
  const bridgeFireflySpots: Array<{ x: number; y: number; z: number }> = [];
  const bridgeRot = bridgeGroup.rotation.y;
  const cosBr = Math.cos(bridgeRot);
  const sinBr = Math.sin(bridgeRot);
  for (let bx = -30; bx <= 30; bx += 12) {
    for (const bz of [-2.8, 2.8]) {
      const bPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 2.4, 6)), timberMat);
      bPost.position.set(bx, 1.4, bz);
      bridgeGroup.add(bPost);
      const wx = 110 + bx * cosBr + bz * sinBr;
      const wz = 95 - bx * sinBr + bz * cosBr;
      bridgeFireflySpots.push({ x: wx, y: 11.4, z: wz });
    }
  }
  // Festive Christmas Garland Arches across the wooden bridge
  const garlandMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.8 }));
  const garlandBulbColors = [0xfef08a, 0xef4444, 0x34d399];
  for (let gIdx = 0; gIdx < 3; gIdx++) {
    const gx = (gIdx - 1) * 20;
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(gx, 3.4, -2.8),
      new THREE.Vector3(gx, 5.9, 0),
      new THREE.Vector3(gx, 3.4, 2.8),
    ]);
    const archMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(archCurve, 12, 0.16, 6, false)), garlandMat);
    bridgeGroup.add(archMesh);
    for (let gb = 1; gb <= 3; gb++) {
      const pt = archCurve.getPointAt(gb / 4);
      const gBulb = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.26, 6, 6)),
        trackMat(
          new THREE.MeshStandardMaterial({
            color: garlandBulbColors[(gIdx + gb) % garlandBulbColors.length],
            emissive: garlandBulbColors[(gIdx + gb) % garlandBulbColors.length],
            emissiveIntensity: 2.0,
          })
        )
      );
      gBulb.position.copy(pt);
      bridgeGroup.add(gBulb);
    }
  }
  root.add(bridgeGroup);

  // Soft Drifting Valley Mist Clouds
  const mistMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.softGlow,
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
    })
  );
  for (let m = 0; m < 18; m++) {
    const angle = (m / 18) * Math.PI * 2;
    const rad = 160 + (m % 4) * 85;
    const mx = Math.cos(angle) * rad;
    const mz = Math.sin(angle) * rad;
    const sprite = new THREE.Sprite(mistMat);
    sprite.position.set(mx, getMantiqueiraHeight(mx, mz) + 7.5, mz);
    sprite.scale.set(82 + (m % 4) * 20, 22, 1);
    root.add(sprite);
  }

  // ---------------------------------------------------------------------------
  // 3. GRAND AGULHAS NEGRAS CIRCUIT (~2.4 KM) + ROADSIDE FIREFLY ANCHORS
  // ---------------------------------------------------------------------------
  const waypoints: THREE.Vector3[] = [];
  const WAYPOINT_COUNT = 20;
  for (let i = 0; i < WAYPOINT_COUNT; i++) {
    const angle = (i / WAYPOINT_COUNT) * Math.PI * 2;
    const radius = 335 + Math.sin(angle * 3) * 62 + Math.cos(angle * 2) * 34;
    const wx = Math.cos(angle) * radius;
    const wz = Math.sin(angle) * radius;
    const groundY = getMantiqueiraHeight(wx, wz);
    waypoints.push(new THREE.Vector3(wx, groundY + 22, wz));
  }

  const circuitCurve = new THREE.CatmullRomCurve3(waypoints, true, 'catmullrom', 0.5);
  const circuitPoints = circuitCurve.getPoints(420);

  // Replace former road lamp-post coordinates with natural glowing firefly clusters
  const ROAD_FIREFLY_CLUSTERS = 78;
  const roadFireflySpots: Array<{ x: number; y: number; z: number }> = [];
  for (let l = 0; l < ROAD_FIREFLY_CLUSTERS; l++) {
    const t = l / ROAD_FIREFLY_CLUSTERS;
    const pt = circuitCurve.getPointAt(t);
    const tang = circuitCurve.getTangentAt(t).normalize();
    const sideN = new THREE.Vector3(-tang.z, 0, tang.x);
    const offset = l % 2 === 0 ? -18 : 18;
    const lx = pt.x + sideN.x * offset;
    const lz = pt.z + sideN.z * offset;
    if (getRiverDistance(lx, lz) < 28) continue;
    const ly = getMantiqueiraHeight(lx, lz);
    roadFireflySpots.push({ x: lx, y: ly, z: lz });
  }

  // ---------------------------------------------------------------------------
  // 4. 14 "CASINHAS ACESAS" WITH WISH TOYS, DROP RINGS, SMOKE & JOY HEARTS
  // ---------------------------------------------------------------------------
  const houses: HouseTarget[] = [];
  const houseRigs: AnimatedHouseRig[] = [];
  let performanceMode = false;
  let studioDetail = false;

  const wallPalette = [0xf5e6cc, 0xf2b880, 0x93c5fd, 0xa7f3d0, 0xfda4af, 0xfde68a, 0xd8b4fe];
  const shirtPalette = [0xef4444, 0x10b981, 0x3b82f6, 0xf59e0b, 0xec4899];

  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.terracottaRoof,
      roughness: 0.74,
      metalness: 0.05,
    })
  );
  const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 }));
  const warmWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff6d6,
      emissive: 0xffb338,
      emissiveIntensity: 2.5,
      roughness: 0.22,
    })
  );
  const chimneyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 }));
  const pineGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.78 }));
  const yardGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.warmGroundGlow,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const goldRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.85,
    })
  );
  const toyAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }));
  const toyWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 }));
  const toyBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 }));
  const toyWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));

  const createSculptedGift = (boxColor: number, scale = 1.0, glowBoost = false): THREE.Group => {
    const g = new THREE.Group();
    const boxMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: boxColor,
        emissive: glowBoost ? boxColor : 0x000000,
        emissiveIntensity: glowBoost ? 0.55 : 0,
        roughness: 0.34,
        metalness: 0.08,
      })
    );
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 1.05, 1.4)), boxMat);
    body.position.y = 0.525;

    const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.54, 0.28, 1.54)), boxMat);
    lid.position.y = 1.12;

    const ribA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.58, 1.3, 0.28)), goldRibbonMat);
    ribA.position.y = 0.65;
    const ribB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 1.3, 1.58)), goldRibbonMat);
    ribB.position.y = 0.65;

    const bowLoop1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.26, 0.075, 8, 16)), goldRibbonMat);
    bowLoop1.position.set(-0.22, 1.42, 0);
    bowLoop1.rotation.z = 0.45;
    bowLoop1.rotation.y = 0.3;

    const bowLoop2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.26, 0.075, 8, 16)), goldRibbonMat);
    bowLoop2.position.set(0.22, 1.42, 0);
    bowLoop2.rotation.z = -0.45;
    bowLoop2.rotation.y = -0.3;

    const bowKnot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 8, 8)), goldRibbonMat);
    bowKnot.position.y = 1.34;

    g.add(body, lid, ribA, ribB, bowLoop1, bowLoop2, bowKnot);
    g.scale.setScalar(scale);
    return g;
  };

  // Sculpted 3D miniature of each child's wished gift!
  const createToyMesh = (wishType: WishType): THREE.Group => {
    const toy = new THREE.Group();
    if (wishType === 'guitar') {
      const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.55, 0.22, 12)), toyWoodMat);
      body.rotation.x = Math.PI / 2;
      body.position.y = 0.7;
      const neck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 1.05, 0.1)), timberMat);
      neck.position.y = 1.45;
      toy.add(body, neck);
    } else if (wishType === 'ball') {
      const ball = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55, 12, 10)), toyWhiteMat);
      ball.position.y = 0.55;
      const stripe = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.53, 0.06, 6, 14)), toyAccentMat);
      stripe.position.y = 0.55;
      toy.add(ball, stripe);
    } else if (wishType === 'bike') {
      const wheel1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.42, 0.07, 6, 14)), stoneMat);
      wheel1.position.set(-0.55, 0.45, 0);
      const wheel2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.42, 0.07, 6, 14)), stoneMat);
      wheel2.position.set(0.55, 0.45, 0);
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.0, 0.12, 0.1)), toyAccentMat);
      frame.position.set(0, 0.78, 0);
      toy.add(wheel1, wheel2, frame);
    } else if (wishType === 'rocket') {
      const hull = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 1.1, 10)), toyWhiteMat);
      hull.position.y = 0.7;
      const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.5, 10)), toyAccentMat);
      nose.position.y = 1.5;
      toy.add(hull, nose);
    } else if (wishType === 'teddy') {
      const body = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 10, 8)), toyWoodMat);
      body.position.y = 0.48;
      const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.35, 10, 8)), toyWoodMat);
      head.position.y = 1.08;
      const earL = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 8, 8)), toyWoodMat);
      earL.position.set(-0.26, 1.36, 0);
      const earR = earL.clone();
      earR.position.x = 0.26;
      toy.add(body, head, earL, earR);
    } else {
      const stack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.35, 0.72)), toyBlueMat);
      stack.position.y = 0.2;
      const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.26, 0.65)), goldRibbonMat);
      top.position.y = 0.52;
      top.rotation.y = 0.25;
      toy.add(stack, top);
    }
    return toy;
  };

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-3.8, 5.7);
  gableShape.lineTo(3.8, 5.7);
  gableShape.lineTo(0, 8.2);
  gableShape.closePath();
  const gableGeo = trackGeo(
    new THREE.ExtrudeGeometry(gableShape, {
      depth: 9.56,
      bevelEnabled: false,
    })
  );
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-4.78, 0, 0);

  const flowerBushMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 }));
  const hibiscusRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.25, roughness: 0.5 })
  );
  const eyeWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }));
  const eyePupilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 }));
  const cheekRosyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.6 }));
  const smileDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.4 }));

  const bulbPalette = [0xfbbf24, 0x34d399, 0xf87171, 0x60a5fa];
  const sharedBulbMats = bulbPalette.map((bCol) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: bCol,
        emissive: bCol,
        emissiveIntensity: 1.9,
      })
    )
  );
  const sharedPiscaBulbGeo = trackGeo(new THREE.SphereGeometry(0.24, 6, 6));
  const yardTreeStarMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 2.5 })
  );

  for (let i = 0; i < KIDS_DATA.length; i++) {
    const t = i / KIDS_DATA.length;
    const splinePt = circuitCurve.getPointAt(t);
    const tangent = circuitCurve.getTangentAt(t).normalize();
    const sideNormal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    const lateral = i % 2 === 0 ? -12 : 12;
    let hx = splinePt.x + sideNormal.x * lateral;
    let hz = splinePt.z + sideNormal.z * lateral;
    if (getRiverDistance(hx, hz) < 42) {
      const rz = getRiverZ(hx);
      const sign = hz >= rz ? 1 : -1;
      hz = rz + sign * 46;
    }
    const hy = getMantiqueiraHeight(hx, hz);

    const houseGroup = new THREE.Group();
    houseGroup.position.set(hx, hy, hz);
    const rotY = Math.atan2(-tangent.x, -tangent.z) + (i % 2 === 0 ? 0.5 : -0.5);
    houseGroup.rotation.y = rotY;
    root.add(houseGroup);

    // Front normal vector in world space (for Joy Cam framing!)
    const frontDir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).normalize();
    const yardCenter = new THREE.Vector3(hx, hy + 1.5, hz).addScaledVector(frontDir, 6.2);

    // Warm Golden Light Pool on the clearing grass
    const glowHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(38, 38)), yardGlowMat);
    glowHalo.userData.performanceHidden = true;
    glowHalo.rotation.x = -Math.PI / 2;
    glowHalo.position.set(0, 0.35, 1.5);
    houseGroup.add(glowHalo);

    // Glowing Target Drop Ring around the yard for precision aiming!
    const dropRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const dropRingMesh = new THREE.Mesh(trackGeo(new THREE.RingGeometry(8.2, 9.6, 36)), dropRingMat);
    dropRingMesh.rotation.x = -Math.PI / 2;
    dropRingMesh.position.set(0, 0.85, 4.5);
    houseGroup.add(dropRingMesh);

    const stoneParts: THREE.BufferGeometry[] = [];
    const wallParts: THREE.BufferGeometry[] = [];
    const timberParts: THREE.BufferGeometry[] = [];
    const roofParts: THREE.BufferGeometry[] = [];
    const windowParts: THREE.BufferGeometry[] = [];
    const addPart = (
      arr: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0
    ) => {
      if (rx !== 0) geo.rotateX(rx);
      if (ry !== 0) geo.rotateY(ry);
      if (rz !== 0) geo.rotateZ(rz);
      geo.translate(px, py, pz);
      arr.push(geo);
    };

    // Stone Plinth Foundation + Front Yard Terrace (keeps all kids' legs level above sloped terrain) + Chimney Crown
    addPart(stoneParts, new THREE.BoxGeometry(10.6, 3.2, 9.2), 0, -0.7, 0);
    addPart(stoneParts, new THREE.BoxGeometry(11.4, 3.1, 5.4), 0, -0.7, 6.4);
    addPart(stoneParts, new THREE.BoxGeometry(1.36, 0.28, 1.36), 3.0, 9.55, -1.2);

    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.housePlaster,
        color: wallPalette[i % wallPalette.length],
        roughness: 0.82,
      })
    );
    addPart(wallParts, new THREE.BoxGeometry(9.6, 5.0, 7.6), 0, 3.2, 0);
    wallParts.push(gableGeo.clone());

    for (const bx of [-4.75, 4.75]) {
      for (const bz of [-3.75, 3.75]) {
        addPart(timberParts, new THREE.BoxGeometry(0.45, 5.1, 0.45), bx, 3.2, bz);
      }
    }

    // Inverted-V (∧) Colonial Pitched Gable Roof + Ridge + Chimney + Smoke
    const roofAngle = 0.58;
    addPart(roofParts, new THREE.BoxGeometry(11.4, 0.4, 5.65), 0, 6.96, -2.25, -roofAngle);
    addPart(roofParts, new THREE.BoxGeometry(11.4, 0.4, 5.65), 0, 6.96, 2.25, roofAngle);
    addPart(roofParts, new THREE.BoxGeometry(10.2, 0.28, 3.05), 0, 4.78, 5.15, 0.255);
    addPart(timberParts, new THREE.BoxGeometry(11.55, 0.4, 0.55), 0, 8.43, 0);

    for (const side of [-1, 1]) {
      addPart(windowParts, new THREE.CylinderGeometry(0.55, 0.55, 0.24, 12), side * 4.82, 6.75, 0, 0, 0, Math.PI / 2);
      addPart(timberParts, new THREE.TorusGeometry(0.56, 0.08, 6, 12), side * 4.84, 6.75, 0, 0, Math.PI / 2, 0);
      addPart(windowParts, new THREE.BoxGeometry(0.24, 1.7, 2.1), side * 4.82, 3.3, 0);
    }

    const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 2.75, 1.1)), chimneyMat);
    chimney.position.set(3.0, 8.15, -1.2);
    houseGroup.add(chimney);

    // Chimney Smoke Puffs
    const smokePuffs: AnimatedHouseRig['smokePuffs'] = [];
    for (let sm = 0; sm < 3; sm++) {
      const puff = new THREE.Sprite(
        trackMat(
          new THREE.SpriteMaterial({
            map: textures.smokePuff,
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
          })
        )
      );
      puff.position.set(3.0, 10.2 + sm * 1.4, -1.2);
      puff.scale.set(1.6, 1.6, 1);
      houseGroup.add(puff);
      smokePuffs.push({ sprite: puff, phase: sm * 0.33 + i * 0.17 });
    }

    // Front Porch + Posts + Lantern + Door + Windows
    addPart(timberParts, new THREE.BoxGeometry(9.6, 0.45, 2.7), 0, 1.0, 5.05);
    for (const px of [-4.3, -1.5, 1.5, 4.3]) {
      addPart(timberParts, new THREE.CylinderGeometry(0.16, 0.18, 3.65, 7), px, 2.85, 6.15);
    }
    addPart(windowParts, new THREE.SphereGeometry(0.32, 8, 6), 0, 4.25, 5.95);
    addPart(windowParts, new THREE.BoxGeometry(1.6, 3.0, 0.2), 0, 2.4, 3.82);

    for (const wx of [-2.8, 2.8]) {
      addPart(windowParts, new THREE.BoxGeometry(1.75, 1.65, 0.24), wx, 3.3, 3.82);
      addPart(timberParts, new THREE.BoxGeometry(0.12, 1.7, 0.28), wx, 3.3, 3.83);
      addPart(timberParts, new THREE.BoxGeometry(1.8, 0.12, 0.28), wx, 3.3, 3.83);
      addPart(windowParts, new THREE.BoxGeometry(1.75, 1.65, 0.24), wx, 3.3, -3.82);
    }

    houseGroup.add(
      new THREE.Mesh(trackGeo(mergeParts(stoneParts)), stoneMat),
      new THREE.Mesh(trackGeo(mergeParts(wallParts)), wallMat),
      new THREE.Mesh(trackGeo(mergeParts(timberParts)), timberMat),
      new THREE.Mesh(trackGeo(mergeParts(roofParts)), roofMat),
      new THREE.Mesh(trackGeo(mergeParts(windowParts)), warmWindowMat)
    );

    for (const fx of [-5.35, 5.35]) {
      const bush = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.78, 0)), flowerBushMat);
      bush.position.set(fx, 1.25, 5.4);
      bush.userData.performanceHidden = true;
      const bloom = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 6, 6)), hibiscusRedMat);
      bloom.position.set(fx, 1.72, 5.65);
      bloom.userData.performanceHidden = true;
      houseGroup.add(bush, bloom);
    }

    const piscaBulbs: THREE.Mesh[] = [];
    for (let b = -4; b <= 4; b++) {
      const bulb = new THREE.Mesh(sharedPiscaBulbGeo, sharedBulbMats[Math.abs(b) % sharedBulbMats.length]);
      bulb.position.set(b * 1.15, 4.48, 6.45);
      houseGroup.add(bulb);
      piscaBulbs.push(bulb);
    }

    const yardTree = new THREE.Group();
    yardTree.userData.performanceHidden = true;
    yardTree.position.set(6.2, 0.9, 4.2);
    const ytCone1 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.4, 2.6, 8)), pineGreenMat);
    ytCone1.position.y = 1.6;
    const ytCone2 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.0, 2.0, 8)), pineGreenMat);
    ytCone2.position.y = 2.9;
    const ytStar = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.35, 0)), yardTreeStarMat);
    ytStar.position.y = 4.1;
    yardTree.add(ytCone1, ytCone2, ytStar);
    houseGroup.add(yardTree);

    // 2 Animated Children Looking Up, Waving & Running to Gift!
    const kidGroup = new THREE.Group();
    houseGroup.add(kidGroup);
    const animatedKids: AnimatedHouseRig['kids'] = [];

    for (let k = 0; k < 2; k++) {
      const singleKid = new THREE.Group();
      const homeX = k === 0 ? -2.4 : 2.5;
      const homeZ = k === 0 ? 7.4 : 7.8;
      const porchX = k === 0 ? -0.9 : 1.0;
      const porchZ = 5.4;
      const baseY = 0.85;
      singleKid.position.set(homeX, baseY, homeZ);

      const shirtMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: shirtPalette[(i + k) % shirtPalette.length],
          roughness: 0.65,
        })
      );
      const skinMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: k === 0 ? 0xd2996c : 0x8d5524,
          roughness: 0.68,
        })
      );
      const shortsMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }));

      const torso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.34, 0.55, 4, 8)), shirtMat);
      torso.position.y = 0.85;
      const shorts = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.35, 0.32, 0.35, 8)), shortsMat);
      shorts.position.y = 0.45;
      const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.34, 10, 8)), skinMat);
      head.position.y = 1.56;
      const hair = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.36, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.85 }))
      );
      hair.position.y = 1.6;
      hair.rotation.x = -0.2;

      // Expressive 3D Face (+Z faces forward toward the yard & Joy Cam!)
      for (const side of [-1, 1]) {
        const sclera = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.068, 8, 8)), eyeWhiteMat);
        sclera.scale.set(1, 1.15, 0.55);
        sclera.position.set(side * 0.125, 1.59, 0.295);

        const pupil = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 8, 8)), eyePupilMat);
        pupil.scale.set(1, 1.1, 0.55);
        pupil.position.set(side * 0.125, 1.59, 0.322);

        const catchlight = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.016, 6, 6)), eyeWhiteMat);
        catchlight.position.set(side * 0.125 + 0.016, 1.608, 0.342);

        const cheek = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 8, 6)), cheekRosyMat);
        cheek.scale.set(1.2, 0.85, 0.45);
        cheek.position.set(side * 0.195, 1.505, 0.275);

        singleKid.add(sclera, pupil, catchlight, cheek);
      }

      const kidNose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 6, 6)), skinMat);
      kidNose.position.set(0, 1.54, 0.34);
      const kidSmile = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.105, 0.024, 6, 12, Math.PI)),
        smileDarkMat
      );
      kidSmile.position.set(0, 1.485, 0.312);
      kidSmile.rotation.z = Math.PI;
      kidSmile.rotation.x = 0.2;

      // Festive Little Santa Hat on every child!
      const kidHatBrim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.31, 0.065, 6, 12)),
        toyWhiteMat
      );
      kidHatBrim.rotation.x = Math.PI / 2 - 0.15;
      kidHatBrim.position.set(0, 1.82, -0.04);
      const kidHatCone = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.28, 0.52, 8)),
        toyAccentMat
      );
      kidHatCone.position.set(0, 2.06, -0.09);
      kidHatCone.rotation.x = -0.22;
      const kidHatPom = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.08, 6, 6)),
        toyWhiteMat
      );
      kidHatPom.position.set(0, 2.31, -0.14);

      const leftArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.11, 0.42, 4, 6)), shirtMat);
      leftArm.position.set(-0.46, 1.18, 0);
      leftArm.rotation.z = 2.4;

      const rightArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.11, 0.42, 4, 6)), shirtMat);
      rightArm.position.set(0.46, 1.18, 0);
      rightArm.rotation.z = -2.4;

      const legL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.42, 6)), skinMat);
      legL.position.set(-0.19, 0.24, 0);
      const legR = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.42, 6)), skinMat);
      legR.position.set(0.19, 0.24, 0);

      const shoeGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.26));
      const shoeL = new THREE.Mesh(shoeGeo, shortsMat);
      shoeL.position.set(-0.19, 0.05, 0.03);
      const shoeR = new THREE.Mesh(shoeGeo, shortsMat);
      shoeR.position.set(0.19, 0.05, 0.03);

      singleKid.add(
        torso,
        shorts,
        head,
        hair,
        kidNose,
        kidSmile,
        kidHatBrim,
        kidHatCone,
        kidHatPom,
        leftArm,
        rightArm,
        legL,
        legR,
        shoeL,
        shoeR
      );
      kidGroup.add(singleKid);

      animatedKids.push({
        group: singleKid,
        leftArm,
        rightArm,
        phase: i * 1.1 + k * 2.1,
        homeX,
        homeZ,
        porchX,
        porchZ,
        baseY,
      });
    }

    // Floating 3D Gift Beacon above Roof
    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(0, 12.2, 0);

    const floatingGiftIcon = createSculptedGift(0xef4444, 1.35, true);
    const iconHalo = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: textures.softGlow,
          color: 0xffd166,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    iconHalo.position.y = 0.85;
    iconHalo.scale.set(12.5, 12.5, 1);

    const iconRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(2.25, 0.11, 8, 28)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.8,
        })
      )
    );
    iconRing.position.y = 0.8;
    iconRing.rotation.x = Math.PI / 2;

    beaconGroup.add(floatingGiftIcon, iconHalo, iconRing);
    houseGroup.add(beaconGroup);

    // Delivered Gift Pile + Enlarged Featured Dream Toy on Porch!
    const giftSpotGroup = new THREE.Group();
    giftSpotGroup.position.set(-1.6, 1.25, 5.1);
    giftSpotGroup.visible = false;
    const deliveredMain = createSculptedGift(0xef4444, 0.96, true);
    const deliveredSide = createSculptedGift(0x10b981, 0.72, true);
    deliveredSide.position.set(1.2, 0, 0.35);
    deliveredSide.rotation.y = 0.45;
    const toyMesh = createToyMesh(KIDS_DATA[i].wishType);
    toyMesh.scale.setScalar(1.55);
    toyMesh.position.set(2.9, 0.25, 0.2);
    const toyPedestalGlow = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.7, 1.25, 20)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    toyPedestalGlow.rotation.x = -Math.PI / 2;
    toyPedestalGlow.position.set(2.9, 0.06, 0.2);
    giftSpotGroup.add(deliveredMain, deliveredSide, toyMesh, toyPedestalGlow);
    houseGroup.add(giftSpotGroup);

    // Rising Eco Sky Lantern launched when the gift arrives!
    const skyLantern = new THREE.Group();
    skyLantern.position.set(0, 3.6, 6.2);
    skyLantern.visible = false;
    const lanternShade = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.55, 0.38, 1.1, 8)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xff8c1a,
          emissiveIntensity: 2.2,
          roughness: 0.4,
        })
      )
    );
    const lanternHalo = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: textures.softGlow,
          color: 0xffc857,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    lanternHalo.scale.set(4.5, 4.5, 1);
    skyLantern.add(lanternShade, lanternHalo);
    houseGroup.add(skyLantern);

    // Rising Heart & Sparkle Burst Pool for Kids' Celebration
    const heartBurstPool: HeartParticle[] = [];
    for (let hp = 0; hp < 12; hp++) {
      const sp = new THREE.Sprite(
        trackMat(
          new THREE.SpriteMaterial({
            map: hp % 2 === 0 ? textures.heartGlow : textures.softGlow,
            color: hp % 2 === 0 ? 0xfb7185 : 0xfef08a,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        )
      );
      sp.visible = false;
      sp.scale.set(1.35, 1.35, 1);
      houseGroup.add(sp);
      heartBurstPool.push({
        sprite: sp,
        baseX: (hp % 2 === 0 ? -1.1 : 1.1) + (Math.random() - 0.5) * 1.4,
        baseY: 2.3,
        baseZ: 6.2 + (Math.random() - 0.5) * 1.5,
        age: 0,
        active: false,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 2.2 + Math.random() * 2.0,
        vz: (Math.random() - 0.5) * 1.4,
      });
    }

    const houseTarget: HouseTarget = {
      id: i,
      kidName: KIDS_DATA[i].kidName,
      neighborhood: KIDS_DATA[i].neighborhood,
      sector: KIDS_DATA[i].sector,
      wish: KIDS_DATA[i].wish,
      wishType: KIDS_DATA[i].wishType,
      reactionLine: KIDS_DATA[i].reactionLine,
      position: new THREE.Vector3(hx, hy, hz),
      rooftopY: hy + 8.4,
      yardCenter,
      frontDir,
      delivered: false,
      perfectDrop: false,
      joyTimer: 0,
      beaconGroup,
      dropRingMesh,
      giftSpotGroup,
      toyMesh,
      kidGroup,
      roofLights: piscaBulbs,
    };
    houses.push(houseTarget);
    houseRigs.push({
      house: houseTarget,
      houseGroup,
      kids: animatedKids,
      glbChar: null,
      piscaBulbs,
      floatingGiftIcon,
      smokePuffs,
      heartBurstPool,
      skyLantern,
      lanternAge: 0,
      joyTriggered: false,
    });
  }

  // ---------------------------------------------------------------------------
  // 5. VARIED MATA ATLÂNTICA FOREST ACROSS EXPANDED VALLEYS
  // ---------------------------------------------------------------------------
  const isNearHouseOrLake = (x: number, z: number): boolean => {
    if (Math.hypot(x - 110, z - 95) < 64) return true; // Moonlit lagoon
    if (getRiverDistance(x, z) < 29) return true; // Winding river channel & rocky banks
    if (Math.hypot(x + 95, z + 150) < 76) return true; // Bare rocky Pico das Agulhas Negras massif & alpine scrub
    for (const h of houses) {
      if (Math.hypot(x - h.position.x, z - h.position.z) < 25) return true;
    }
    return false;
  };

  const sampleForestPositions = (count: number, seedOffset: number) => {
    const pts: Array<{ x: number; y: number; z: number; scale: number; rotY: number }> = [];
    let attempt = 0;
    while (pts.length < count && attempt < count * 9) {
      attempt++;
      const s1 = Math.sin(attempt * 12.9898 + seedOffset * 78.233) * 43758.5453;
      const s2 = Math.sin(attempt * 93.9898 + seedOffset * 41.123) * 29432.1234;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const angle = r1 * Math.PI * 2;
      const rad = 30 + Math.sqrt(r2) * 620;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      if (isNearHouseOrLake(x, z)) continue;
      const y = getMantiqueiraHeight(x, z);
      const scale = 0.8 + ((attempt * 17) % 48) / 100;
      pts.push({ x, y: y - 0.4, z, scale, rotY: r1 * Math.PI * 2 });
    }
    return pts;
  };

  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.bark,
      color: 0x6b4b35,
      roughness: 0.92,
    })
  );

  const applyBreezeShader = (mat: THREE.MeshStandardMaterial, swayAmp: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = foliageTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hFactor = max(0.0, (position.y - 2.0) * 0.08);
           transformed.x += sin(uTime * 1.5 + position.y * 0.4) * ${swayAmp.toFixed(3)} * hFactor;
           transformed.z += cos(uTime * 1.2 + position.x * 0.4) * ${(swayAmp * 0.7).toFixed(3)} * hFactor;`
        );
    };
  };

  const dummy = new THREE.Object3D();
  const cVar = new THREE.Color();

  // SPECIES 1: Araucária-do-Paraná
  const araucariaPts = sampleForestPositions(150, 1);
  const araTrunkParts: THREE.BufferGeometry[] = [];
  araTrunkParts.push(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(1.15, 0),
        new THREE.Vector2(0.75, 2.5),
        new THREE.Vector2(0.58, 9.0),
        new THREE.Vector2(0.42, 16.2),
        new THREE.Vector2(0.18, 17.5),
      ],
      8
    )
  );
  const araCrownParts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2;
    const hY = 12.6 + (b % 2) * 1.4;
    const len = 4.6 + (b % 3) * 0.4;
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, hY, 0),
      new THREE.Vector3(Math.cos(a) * len * 0.55, hY + 0.3, Math.sin(a) * len * 0.55),
      new THREE.Vector3(Math.cos(a) * len, hY + 1.5, Math.sin(a) * len),
    ]);
    araTrunkParts.push(new THREE.TubeGeometry(bCurve, 6, 0.16, 5, false));
    const tuft = new THREE.CylinderGeometry(2.15, 0.85, 1.35, 7);
    tuft.translate(Math.cos(a) * len, hY + 1.85, Math.sin(a) * len);
    araCrownParts.push(tuft);
  }
  const apexTuft = new THREE.CylinderGeometry(2.6, 1.0, 1.6, 8);
  apexTuft.translate(0, 17.3, 0);
  araCrownParts.push(apexTuft);

  const araTrunkGeo = trackGeo(mergeParts(araTrunkParts));
  const araCrownGeo = trackGeo(mergeParts(araCrownParts));
  const araCrownMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.foliage, color: 0xffffff, roughness: 0.86 })
  );
  applyBreezeShader(araCrownMat, 0.22);

  const araTrunks = new THREE.InstancedMesh(araTrunkGeo, trunkMat, araucariaPts.length);
  const araCrowns = new THREE.InstancedMesh(araCrownGeo, araCrownMat, araucariaPts.length);
  araucariaPts.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    araTrunks.setMatrixAt(idx, dummy.matrix);
    araCrowns.setMatrixAt(idx, dummy.matrix);
    cVar.setHSL(0.39 + (idx % 5) * 0.012, 0.54, 0.16 + (idx % 4) * 0.022);
    araCrowns.setColorAt(idx, cVar);
  });
  araTrunks.computeBoundingSphere();
  araCrowns.computeBoundingSphere();
  root.add(araTrunks, araCrowns);

  // SPECIES 2: Ipês, Quaresmeiras & Copaíbas
  const broadPts = sampleForestPositions(210, 7);
  const broadTrunkParts: THREE.BufferGeometry[] = [];
  broadTrunkParts.push(
    new THREE.LatheGeometry(
      [new THREE.Vector2(1.05, 0), new THREE.Vector2(0.62, 2.2), new THREE.Vector2(0.48, 6.2)],
      7
    )
  );
  for (let limb = 0; limb < 3; limb++) {
    const la = (limb / 3) * Math.PI * 2 + 0.4;
    const lCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 5.2, 0),
      new THREE.Vector3(Math.cos(la) * 1.4, 7.2, Math.sin(la) * 1.4),
      new THREE.Vector3(Math.cos(la) * 2.5, 8.8, Math.sin(la) * 2.5),
    ]);
    broadTrunkParts.push(new THREE.TubeGeometry(lCurve, 5, 0.18, 5, false));
  }
  const broadCrownParts: THREE.BufferGeometry[] = [];
  const lobeSpecs: Array<[number, number, number, number, number]> = [
    [0, 10.6, 0, 3.6, 0.85],
    [2.4, 9.0, 1.3, 2.9, 0.8],
    [-2.3, 9.2, 1.5, 2.8, 0.82],
    [0.6, 9.1, -2.5, 2.9, 0.8],
    [-1.4, 11.4, -0.8, 2.5, 0.78],
  ];
  for (const [lx, ly, lz, r, sy] of lobeSpecs) {
    const lobe = new THREE.IcosahedronGeometry(r, 1);
    lobe.scale(1.15, sy, 1.12);
    lobe.translate(lx, ly, lz);
    broadCrownParts.push(lobe);
  }
  const broadTrunkGeo = trackGeo(mergeParts(broadTrunkParts));
  const broadCrownGeo = trackGeo(mergeParts(broadCrownParts));
  const broadCrownMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.foliage, color: 0xffffff, roughness: 0.86 })
  );
  applyBreezeShader(broadCrownMat, 0.28);

  const broadTrunks = new THREE.InstancedMesh(broadTrunkGeo, trunkMat, broadPts.length);
  const broadCrowns = new THREE.InstancedMesh(broadCrownGeo, broadCrownMat, broadPts.length);
  broadPts.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    broadTrunks.setMatrixAt(idx, dummy.matrix);
    broadCrowns.setMatrixAt(idx, dummy.matrix);
    if (idx % 12 === 0) cVar.setHex(0x5b216e);
    else if (idx % 17 === 0) cVar.setHex(0x8a6d1c);
    else if (idx % 23 === 0) cVar.setHex(0x833856);
    else cVar.setHSL(0.36 + (idx % 6) * 0.016, 0.55, 0.17 + (idx % 5) * 0.022);
    broadCrowns.setColorAt(idx, cVar);
  });
  broadTrunks.computeBoundingSphere();
  broadCrowns.computeBoundingSphere();
  root.add(broadTrunks, broadCrowns);

  // SPECIES 3: Palmeira Juçara
  const palmPts = sampleForestPositions(95, 15);
  const palmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.45, 4.0, 0.2),
    new THREE.Vector3(0.95, 8.5, 0.35),
    new THREE.Vector3(1.1, 12.2, 0.3),
  ]);
  const palmTrunkGeo = trackGeo(new THREE.TubeGeometry(palmCurve, 10, 0.32, 6, false));
  const frondParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 7; f++) {
    const fa = (f / 7) * Math.PI * 2;
    const fCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.1, 12.2, 0.3),
      new THREE.Vector3(1.1 + Math.cos(fa) * 2.1, 13.1, 0.3 + Math.sin(fa) * 2.1),
      new THREE.Vector3(1.1 + Math.cos(fa) * 4.2, 11.7, 0.3 + Math.sin(fa) * 4.2),
      new THREE.Vector3(1.1 + Math.cos(fa) * 5.2, 10.1, 0.3 + Math.sin(fa) * 5.2),
    ]);
    const frondBlade = new THREE.TubeGeometry(fCurve, 7, 0.28, 4, false);
    frondBlade.scale(1, 0.45, 1);
    frondParts.push(frondBlade);
  }
  const palmCrownGeo = trackGeo(mergeParts(frondParts));
  const palmCrownMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.foliage, color: 0x1b6e3c, roughness: 0.78 })
  );
  applyBreezeShader(palmCrownMat, 0.35);

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, trunkMat, palmPts.length);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmPts.length);
  palmPts.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);
    palmCrowns.setMatrixAt(idx, dummy.matrix);
  });
  palmTrunks.computeBoundingSphere();
  palmCrowns.computeBoundingSphere();
  root.add(palmTrunks, palmCrowns);

  // SPECIES 4: Samambaias & Granite Boulders
  const fernPts = sampleForestPositions(130, 42);
  const fernParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 5; f++) {
    const fa = (f / 5) * Math.PI * 2;
    const fLeaf = new THREE.ConeGeometry(0.65, 2.2, 4);
    fLeaf.rotateZ(-1.05);
    fLeaf.rotateY(fa);
    fLeaf.translate(Math.cos(fa) * 0.7, 0.65, Math.sin(fa) * 0.7);
    fernParts.push(fLeaf);
  }
  const fernGeo = trackGeo(mergeParts(fernParts));
  const fernMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c6436, roughness: 0.85 }));
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernPts.length);
  fernPts.forEach((p, idx) => {
    dummy.position.set(p.x, p.y + 0.1, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.setScalar(p.scale * 1.1);
    dummy.updateMatrix();
    ferns.setMatrixAt(idx, dummy.matrix);
  });
  ferns.computeBoundingSphere();
  root.add(ferns);

  const rockPts = sampleForestPositions(75, 29);
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(2.4, 0));
  rockGeo.scale(1.3, 0.72, 1.1);
  const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x333c4d, roughness: 0.92 }));
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPts.length);
  rockPts.forEach((p, idx) => {
    dummy.position.set(p.x, p.y + 0.5, p.z);
    dummy.rotation.set(0.2 * (idx % 3), p.rotY, 0.15 * (idx % 2));
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    rocks.setMatrixAt(idx, dummy.matrix);
  });
  rocks.computeBoundingSphere();
  root.add(rocks);

  // ---------------------------------------------------------------------------
  // 6. GPU-ANIMATED MATA ATLÂNTICA, ROADSIDE & VALLEY PIRILAMPOS (FIREFLIES)
  // ---------------------------------------------------------------------------
  const VALLEY_FIREFLIES = 560;
  const FIREFLIES_PER_ROAD_SPOT = 6;
  const FIREFLIES_PER_BRIDGE_SPOT = 2;
  const PIRILAMPOS_COUNT =
    VALLEY_FIREFLIES +
    roadFireflySpots.length * FIREFLIES_PER_ROAD_SPOT +
    bridgeFireflySpots.length * FIREFLIES_PER_BRIDGE_SPOT;
  const ffPos = new Float32Array(PIRILAMPOS_COUNT * 3);
  const ffPhase = new Float32Array(PIRILAMPOS_COUNT);
  const ffSpeed = new Float32Array(PIRILAMPOS_COUNT);
  const ffSize = new Float32Array(PIRILAMPOS_COUNT);
  const ffTint = new Float32Array(PIRILAMPOS_COUNT);

  let ffIdx = 0;
  for (let i = 0; i < VALLEY_FIREFLIES; i++) {
    const a = Math.random() * Math.PI * 2;
    const isOuterValley = i >= 330;
    const r = isOuterValley ? 440 + Math.random() * 340 : 40 + Math.random() * 410;
    const fx = Math.cos(a) * r;
    const fz = Math.sin(a) * r;
    const fy =
      getMantiqueiraHeight(fx, fz) +
      (isOuterValley ? 2.0 + Math.random() * 10 : 2.2 + Math.random() * 15);
    ffPos[ffIdx * 3] = fx;
    ffPos[ffIdx * 3 + 1] = fy;
    ffPos[ffIdx * 3 + 2] = fz;
    ffPhase[ffIdx] = Math.random() * Math.PI * 2;
    ffSpeed[ffIdx] = 1.6 + Math.random() * 2.2;
    ffSize[ffIdx] = isOuterValley ? 5.6 + Math.random() * 3.2 : 3.6 + Math.random() * 2.6;
    ffTint[ffIdx] = Math.random();
    ffIdx++;
  }

  for (const spot of roadFireflySpots) {
    for (let k = 0; k < FIREFLIES_PER_ROAD_SPOT; k++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.2 + Math.random() * 5.8;
      const fx = spot.x + Math.cos(ang) * rad;
      const fz = spot.z + Math.sin(ang) * rad;
      const fy = getMantiqueiraHeight(fx, fz) + 1.4 + Math.random() * 5.2;
      ffPos[ffIdx * 3] = fx;
      ffPos[ffIdx * 3 + 1] = fy;
      ffPos[ffIdx * 3 + 2] = fz;
      ffPhase[ffIdx] = Math.random() * Math.PI * 2;
      ffSpeed[ffIdx] = 1.8 + Math.random() * 2.4;
      ffSize[ffIdx] = 4.2 + Math.random() * 3.2;
      ffTint[ffIdx] = 0.25 + Math.random() * 0.75;
      ffIdx++;
    }
  }

  for (const bSpot of bridgeFireflySpots) {
    for (let k = 0; k < FIREFLIES_PER_BRIDGE_SPOT; k++) {
      ffPos[ffIdx * 3] = bSpot.x + (Math.random() - 0.5) * 3.2;
      ffPos[ffIdx * 3 + 1] = bSpot.y + Math.random() * 2.6;
      ffPos[ffIdx * 3 + 2] = bSpot.z + (Math.random() - 0.5) * 3.2;
      ffPhase[ffIdx] = Math.random() * Math.PI * 2;
      ffSpeed[ffIdx] = 1.7 + Math.random() * 2.1;
      ffSize[ffIdx] = 3.8 + Math.random() * 2.5;
      ffTint[ffIdx] = 0.35 + Math.random() * 0.65;
      ffIdx++;
    }
  }
  const ffGeo = trackGeo(new THREE.BufferGeometry());
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('aPhase', new THREE.BufferAttribute(ffPhase, 1));
  ffGeo.setAttribute('aSpeed', new THREE.BufferAttribute(ffSpeed, 1));
  ffGeo.setAttribute('aSize', new THREE.BufferAttribute(ffSize, 1));
  ffGeo.setAttribute('aTint', new THREE.BufferAttribute(ffTint, 1));

  const ffMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: foliageTime,
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.25) },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aSize;
        attribute float aTint;
        varying float vPulse;
        varying float vTint;
        void main() {
          vec3 pos = position;
          pos.x += sin(uTime * 0.75 + aPhase) * 2.6;
          pos.y += cos(uTime * 1.15 + aPhase * 1.3) * 1.35;
          pos.z += cos(uTime * 0.65 + aPhase * 1.7) * 2.6;
          float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase * 3.1);
          vPulse = 0.14 + 0.86 * pow(wave, 2.8);
          vTint = aTint;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (340.0 / max(18.0, -mvPosition.z)), 2.5, 22.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vPulse;
        varying float vTint;
        void main() {
          vec2 cxy = 2.0 * gl_PointCoord - 1.0;
          float r2 = dot(cxy, cxy);
          if (r2 > 1.0) discard;
          float glow = pow(1.0 - r2, 2.2);
          vec3 colLime = vec3(0.85, 0.98, 0.52);
          vec3 colGold = vec3(1.0, 0.88, 0.36);
          vec3 col = mix(colLime, colGold, vTint);
          gl_FragColor = vec4(col * (0.95 + glow * 0.65), glow * vPulse * 0.92);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const fireflyPoints = new THREE.Points(ffGeo, ffMat);
  fireflyPoints.frustumCulled = false;
  root.add(fireflyPoints);

  // ---------------------------------------------------------------------------
  // 7. 14 ARCOS ESTRELADOS (BORDA DE LUZ) & 18 COLLECTIBLE SKY STARS
  // ---------------------------------------------------------------------------
  const starRings: StarRing[] = [];
  const archLightCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xbae6fd,
      emissiveIntensity: 2.9,
      roughness: 0.12,
      metalness: 0.08,
    })
  );
  const archLightAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const archStarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff3b0,
      emissiveIntensity: 2.4,
      roughness: 0.18,
      metalness: 0.45,
    })
  );
  const archPortalMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.portalRing,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const starShape = createFivePointStarShape(1.45, 0.62);
  const sculptedStarGeo = trackGeo(
    new THREE.ExtrudeGeometry(starShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 2,
    })
  );
  sculptedStarGeo.center();

  const sharedRingCoreGeo = trackGeo(new THREE.TorusGeometry(7.45, 0.22, 12, 48));
  const sharedRingAuraGeo = trackGeo(new THREE.TorusGeometry(7.45, 0.56, 8, 48));
  const sharedPortalDiscGeo = trackGeo(new THREE.CircleGeometry(7.2, 32));

  const RING_COUNT = 14;
  for (let i = 0; i < RING_COUNT; i++) {
    const t = (i + 0.5) / RING_COUNT;
    const pos = circuitCurve.getPointAt(t);
    const tangent = circuitCurve.getTangentAt(t).normalize();

    const ringGroup = new THREE.Group();
    ringGroup.position.copy(pos);
    ringGroup.lookAt(pos.clone().add(tangent));

    const lightCore = new THREE.Mesh(sharedRingCoreGeo, archLightCoreMat);
    const lightAura = new THREE.Mesh(sharedRingAuraGeo, archLightAuraMat);
    const portalDisc = new THREE.Mesh(sharedPortalDiscGeo, archPortalMat);
    const centerStar = new THREE.Mesh(sculptedStarGeo, archStarMat);
    ringGroup.add(lightCore, lightAura, portalDisc, centerStar);
    root.add(ringGroup);

    starRings.push({
      id: i,
      position: pos.clone(),
      tangent: tangent.clone(),
      mesh: ringGroup,
      cooldown: 0,
    });
  }

  // 18 Golden Collectible Sky Stars along scenic paths
  const collectibleStars: CollectibleStar[] = [];
  const COLLECTIBLE_COUNT = 18;
  for (let c = 0; c < COLLECTIBLE_COUNT; c++) {
    const t = (c + 0.28) / COLLECTIBLE_COUNT;
    const pt = circuitCurve.getPointAt(t);
    const tang = circuitCurve.getTangentAt(t).normalize();
    const sideN = new THREE.Vector3(-tang.z, 0, tang.x);
    const sway = Math.sin(c * 1.9) * 16;
    const pos = new THREE.Vector3(pt.x + sideN.x * sway, pt.y + 4 + (c % 3) * 4, pt.z + sideN.z * sway);

    const starGrp = new THREE.Group();
    starGrp.position.copy(pos);
    const starMesh = new THREE.Mesh(sculptedStarGeo, archStarMat);
    starMesh.scale.setScalar(1.35);
    const starHalo = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: textures.softGlow,
          color: 0xfde047,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    starHalo.scale.set(9.5, 9.5, 1);
    starGrp.add(starMesh, starHalo);
    root.add(starGrp);

    collectibleStars.push({
      id: c,
      position: pos,
      mesh: starGrp,
      collected: false,
    });
  }

  let highlightedRingId: number | null = null;
  const setHighlightedRingId = (ringId: number | null) => {
    highlightedRingId = ringId;
  };

  // ---------------------------------------------------------------------------
  // 8. CELEBRATORY FIREWORKS POOL
  // ---------------------------------------------------------------------------
  const FW_PARTICLES = 48;
  const fireworks: FireworkBurst[] = [];
  const fwPalette = [0xfbbf24, 0x34d399, 0xfb7185, 0x38bdf8, 0xfef08a];

  for (let f = 0; f < 8; f++) {
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 3), 3));
    const mat = trackMat(
      new THREE.PointsMaterial({
        size: 3.1,
        map: textures.softGlow,
        color: fwPalette[f % fwPalette.length],
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false;
    root.add(pts);
    fireworks.push({
      points: pts,
      velocities: new Float32Array(FW_PARTICLES * 3),
      age: 0,
      maxAge: 1.45,
      active: false,
    });
  }

  let fwIdx = 0;
  const spawnFirework = (origin: THREE.Vector3, colorHex?: number) => {
    const fw = fireworks[fwIdx];
    fwIdx = (fwIdx + 1) % fireworks.length;

    const posAttrFw = fw.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < FW_PARTICLES; i++) {
      posAttrFw.setXYZ(i, origin.x, origin.y, origin.z);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 11 + Math.random() * 15;
      fw.velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      fw.velocities[i * 3 + 1] = Math.cos(phi) * speed + 5.5;
      fw.velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }
    posAttrFw.needsUpdate = true;

    const mat = fw.points.material as THREE.PointsMaterial;
    mat.color.setHex(colorHex ?? fwPalette[Math.floor(Math.random() * fwPalette.length)]);
    mat.opacity = 1;
    fw.points.visible = true;
    fw.age = 0;
    fw.maxAge = 1.45;
    fw.active = true;
  };

  // ---------------------------------------------------------------------------
  // 9. PER-FRAME ANIMATION (WITH DISTANCE CULLING & ZERO FIREFLY CPU LOOP)
  // ---------------------------------------------------------------------------
  const _ssTarget = new THREE.Vector3();

  const update = (time: number, dt: number, sleighPos?: THREE.Vector3, replayHighDetail = false) => {
    foliageTime.value = time;

    for (let c = 0; c < crossGroup.children.length; c++) {
      const sp = crossGroup.children[c] as THREE.Sprite;
      const mat = sp.material as THREE.SpriteMaterial;
      mat.opacity = 0.78 + 0.22 * Math.sin(time * 2.3 + c * 1.4);
    }

    // Shooting star animation across southern night sky
    if (!ssActive) {
      ssCooldown -= dt;
      if (ssCooldown <= 0) {
        ssActive = true;
        ssAge = 0;
        ssCooldown = 7 + Math.random() * 6;
        const angle = Math.random() * Math.PI * 2;
        ssStart.set(Math.cos(angle) * 520, 340 + Math.random() * 140, Math.sin(angle) * 520);
        ssDir.set(-Math.sin(angle) * 260, -110, Math.cos(angle) * 260);
        shootingStarGroup.position.copy(ssStart);
        _ssTarget.copy(ssStart).add(ssDir);
        shootingStarGroup.lookAt(_ssTarget);
        shootingStarGroup.rotateY(-Math.PI / 2);
        shootingStarGroup.visible = true;
      }
    } else {
      ssAge += dt;
      shootingStarGroup.position.addScaledVector(ssDir, dt);
      if (ssAge > 1.35) {
        ssActive = false;
        shootingStarGroup.visible = false;
      }
    }

    for (const wm of wfMistSprites) {
      const wave = Math.sin(time * 2.1 + wm.phase);
      wm.sprite.position.y = wm.baseY + (wave * 0.5 + 0.5) * 2.2;
      (wm.sprite.material as THREE.SpriteMaterial).opacity = 0.25 + 0.14 * wave;
    }

    // Pulse all 4 shared bulb materials once per frame instead of 294 separate materials
    for (let bm = 0; bm < sharedBulbMats.length; bm++) {
      sharedBulbMats[bm].emissiveIntensity = 1.3 + 1.15 * Math.sin(time * 4.8 + bm * 1.4);
    }

    let nearestTargetId: number | null = null;
    if (sleighPos && !replayHighDetail && !studioDetail) {
      let best = Infinity;
      for (const h of houses) {
        if (h.delivered) continue;
        const dx = h.position.x - sleighPos.x;
        const dz = h.position.z - sleighPos.z;
        const d = dx * dx + dz * dz;
        if (d < best) {
          best = d;
          nearestTargetId = h.id;
        }
      }
    }

    for (const rig of houseRigs) {
      const delivered = rig.house.delivered;
      const distSq = sleighPos
        ? (rig.house.position.x - sleighPos.x) * (rig.house.position.x - sleighPos.x) +
          (rig.house.position.z - sleighPos.z) * (rig.house.position.z - sleighPos.z)
        : 0;
      const isNear = replayHighDetail || !sleighPos || distSq < 180 * 180 || rig.house.joyTimer > 0;
      const isVisibleDetail = replayHighDetail || !sleighPos || distSq < 250 * 250 || rig.house.joyTimer > 0;

      // Distance culling: only nearby houses plus the current target are drawn.
      // This is the biggest win on software rendering (hundreds of draw calls).
      if (sleighPos && !replayHighDetail && !studioDetail) {
        const cullDist = performanceMode ? 420 : 900;
        rig.houseGroup.visible =
          distSq < cullDist * cullDist || rig.house.id === nearestTargetId;
      } else {
        rig.houseGroup.visible = true;
      }

      if (!delivered) {
        if (freeFlightVisuals) {
          rig.house.beaconGroup.visible = false;
          rig.house.dropRingMesh.visible = false;
        } else {
          rig.house.beaconGroup.visible = true;
          rig.house.dropRingMesh.visible = true;
          if (isVisibleDetail) {
            rig.floatingGiftIcon.rotation.y = time * 1.9 + rig.house.id;
            rig.floatingGiftIcon.position.y = Math.sin(time * 2.6 + rig.house.id) * 0.55;
          }

          const ringMat = rig.house.dropRingMesh.material as THREE.MeshBasicMaterial;
          if (distSq < 38 * 38) {
            ringMat.color.setHex(0x34d399);
            ringMat.opacity = 0.75 + 0.2 * Math.sin(time * 8);
            rig.house.dropRingMesh.scale.setScalar(1.06 + 0.05 * Math.sin(time * 8));
          } else {
            ringMat.color.setHex(0xfbbf24);
            ringMat.opacity = 0.42 + 0.14 * Math.sin(time * 3 + rig.house.id);
            rig.house.dropRingMesh.scale.setScalar(1.0);
          }
        }
      } else {
        rig.house.dropRingMesh.visible = false;
        rig.house.giftSpotGroup.visible = isVisibleDetail;
        if (isVisibleDetail) {
          rig.house.toyMesh.rotation.y = time * 1.65;
        }
        if (rig.house.joyTimer > 0) {
          rig.house.joyTimer = Math.max(0, rig.house.joyTimer - dt);
        }

        // Trigger joyful heart/star particle fountain + sky lantern once on delivery!
        if (!rig.joyTriggered) {
          rig.joyTriggered = true;
          rig.skyLantern.visible = true;
          rig.lanternAge = 0;
          rig.skyLantern.position.set(0, 3.6, 6.2);
          for (const hp of rig.heartBurstPool) {
            hp.active = true;
            hp.age = 0;
            hp.sprite.visible = true;
            hp.sprite.position.set(hp.baseX, hp.baseY, hp.baseZ);
            (hp.sprite.material as THREE.SpriteMaterial).opacity = 1;
          }
        }

        if (rig.skyLantern.visible) {
          rig.lanternAge += dt;
          rig.skyLantern.position.y = 3.6 + rig.lanternAge * 4.4;
          rig.skyLantern.position.x = Math.sin(rig.lanternAge * 1.1 + rig.house.id) * 2.2;
          if (rig.lanternAge > 11.5) {
            rig.skyLantern.visible = false;
          }
        }
      }

      if (isNear) {
        // Animate rising hearts/sparkles
        for (const hp of rig.heartBurstPool) {
          if (!hp.active) continue;
          hp.age += dt;
          hp.sprite.position.x += hp.vx * dt;
          hp.sprite.position.y += hp.vy * dt;
          hp.sprite.position.z += hp.vz * dt;
          const fade = Math.max(0, 1 - hp.age / 2.8);
          (hp.sprite.material as THREE.SpriteMaterial).opacity = fade;
          if (hp.age >= 2.8) {
            if (delivered) {
              hp.age = 0;
              hp.sprite.position.set(hp.baseX, hp.baseY, hp.baseZ);
              (hp.sprite.material as THREE.SpriteMaterial).opacity = 0.85;
            } else {
              hp.active = false;
              hp.sprite.visible = false;
            }
          }
        }

        // Chimney smoke puffs rising smoothly
        for (const sp of rig.smokePuffs) {
          const cycle = (time * 0.25 + sp.phase) % 1;
          sp.sprite.position.y = 10.0 + cycle * 6.5;
          sp.sprite.position.x = 3.0 + Math.sin(time * 0.8 + sp.phase * 6) * 0.8;
          const s = 1.1 + cycle * 2.2;
          sp.sprite.scale.set(s, s, 1);
          (sp.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(cycle * Math.PI) * 0.42;
        }

        const sleighClose = distSq < 95 * 95;
        for (const kid of rig.kids) {
          const jumpFreq = delivered ? 9.2 : sleighClose ? 6.5 : 4.2;
          const jumpAmp = delivered ? 1.3 : sleighClose ? 0.85 : 0.42;
          const hop = Math.abs(Math.sin(time * jumpFreq + kid.phase));
          kid.group.position.y = kid.baseY + hop * jumpAmp;

          const targetX = delivered ? kid.porchX : kid.homeX;
          const targetZ = delivered ? kid.porchZ : kid.homeZ;
          kid.group.position.x = THREE.MathUtils.damp(kid.group.position.x, targetX, 3.2, dt);
          kid.group.position.z = THREE.MathUtils.damp(kid.group.position.z, targetZ, 3.2, dt);

          if (delivered) {
            kid.group.rotation.y = Math.sin(time * 2.4 + kid.phase) * 0.22;
          } else {
            kid.group.rotation.y = 0;
          }

          const waveBoost = delivered || sleighClose ? 0.72 : 0.35;
          kid.leftArm.rotation.z = 2.0 + Math.sin(time * 11 + kid.phase) * waveBoost;
          kid.rightArm.rotation.z = -2.0 - Math.cos(time * 11 + kid.phase) * waveBoost;
        }
      }

      if (rig.glbChar) {
        rig.glbChar.root.visible = isVisibleDetail && !performanceMode;
        if (delivered && !rig.glbChar.celebrating) {
          rig.glbChar.celebrating = true;
          if (rig.glbChar.celebrateAction && rig.glbChar.idleAction) {
            rig.glbChar.celebrateAction.reset().play();
            rig.glbChar.idleAction.crossFadeTo(rig.glbChar.celebrateAction, 0.35, false);
          }
        }
        if (isNear) {
          rig.glbChar.mixer.update(dt);
        }
      }
    }

    for (const sr of starRings) {
      const starMesh = sr.mesh.children[sr.mesh.children.length - 1];
      if (starMesh) {
        starMesh.rotation.y = time * 2.1;
        starMesh.rotation.z = Math.sin(time * 1.5 + sr.id) * 0.15;
      }
      const isHighlighted = highlightedRingId === sr.id;
      const targetScale = isHighlighted ? 1.14 + Math.sin(time * 5.0) * 0.05 : 1.0;
      sr.mesh.scale.setScalar(THREE.MathUtils.lerp(sr.mesh.scale.x, targetScale, dt * 6));
      if (sr.cooldown > 0) {
        sr.cooldown = Math.max(0, sr.cooldown - dt);
      }
    }

    for (const cs of collectibleStars) {
      if (cs.collected) continue;
      cs.mesh.rotation.y = time * 2.4 + cs.id;
      cs.mesh.position.y = cs.position.y + Math.sin(time * 2.8 + cs.id) * 0.9;
    }

    for (const fw of fireworks) {
      if (!fw.active) continue;
      fw.age += dt;
      if (fw.age >= fw.maxAge) {
        fw.active = false;
        fw.points.visible = false;
        continue;
      }
      const pAttr = fw.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < FW_PARTICLES; i++) {
        fw.velocities[i * 3 + 1] -= 9.5 * dt;
        pAttr.setXYZ(
          i,
          pAttr.getX(i) + fw.velocities[i * 3] * dt,
          pAttr.getY(i) + fw.velocities[i * 3 + 1] * dt,
          pAttr.getZ(i) + fw.velocities[i * 3 + 2] * dt
        );
      }
      pAttr.needsUpdate = true;
      (fw.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - fw.age / fw.maxAge);
    }
  };

  // Reusable parachute gift meshes for replay visualization
  const replayChutePool: THREE.Group[] = [];
  const makeReplayChuteGift = (): THREE.Group => {
    const g = new THREE.Group();
    const box = createSculptedGift(0x10b981, 1.0, false);
    box.position.y = -0.45;
    const chute = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(1.65, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: textures.parachuteStripes,
          roughness: 0.55,
          side: THREE.DoubleSide,
        })
      )
    );
    chute.position.y = 2.45;
    const cordMat = trackMat(new THREE.LineBasicMaterial({ color: 0xfef08a }));
    const cordGeo = trackGeo(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-1.35, 2.45, 0),
        new THREE.Vector3(0, 0.85, 0),
        new THREE.Vector3(1.35, 2.45, 0),
        new THREE.Vector3(0, 2.45, -1.35),
        new THREE.Vector3(0, 0.85, 0),
        new THREE.Vector3(0, 2.45, 1.35),
      ])
    );
    const cords = new THREE.Line(cordGeo, cordMat);
    g.add(box, chute, cords);
    g.visible = false;
    root.add(g);
    return g;
  };
  replayChutePool.push(makeReplayChuteGift(), makeReplayChuteGift());
  const _chuteStart = new THREE.Vector3();
  const _chuteEnd = new THREE.Vector3();

  let freeFlightVisuals = false;
  const setFreeFlightVisuals = (enabled: boolean) => {
    freeFlightVisuals = enabled;
    for (const rig of houseRigs) {
      const showBeacon = !enabled && !rig.house.delivered;
      rig.house.beaconGroup.visible = showBeacon;
      rig.house.dropRingMesh.visible = showBeacon;
    }
  };

  /**
   * Low-end / software-rendering mode: hides the many decorative house meshes
   * (roof bulbs, kids, smoke, yard trees) and halves the instanced vegetation.
   * Distance culling in `update` keeps only nearby houses + the current target.
   */
  const setPerformanceMode = (enabled: boolean) => {
    if (performanceMode === enabled) return;
    performanceMode = enabled;

    for (const rig of houseRigs) {
      for (const bulb of rig.piscaBulbs) bulb.visible = !enabled;
      for (const puff of rig.smokePuffs) puff.sprite.visible = !enabled;
      for (const kid of rig.kids) kid.group.visible = !enabled;
      if (rig.glbChar) rig.glbChar.root.visible = !enabled;
      rig.houseGroup.traverse((child) => {
        if (child.userData.performanceHidden) child.visible = !enabled;
      });
      rig.house.giftSpotGroup.traverse((child) => {
        if (child.userData.giftLodHigh) child.visible = !enabled;
        if (child.userData.giftLodLow) child.visible = enabled;
      });
    }

    root.traverse((obj) => {
      const mesh = obj as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) return;
      const data = mesh.userData as { baseCount?: number };
      if (data.baseCount === undefined) data.baseCount = mesh.count;
      mesh.count = enabled
        ? Math.max(1, Math.floor(data.baseCount * 0.3))
        : data.baseCount;
    });
  };

  const resetTargets = () => {
    highlightedRingId = null;
    for (const rg of replayChutePool) {
      rg.visible = false;
    }
    for (const fw of fireworks) {
      fw.active = false;
      fw.points.visible = false;
    }
    for (const rig of houseRigs) {
      const h = rig.house;
      h.delivered = false;
      h.perfectDrop = false;
      h.joyTimer = 0;
      h.beaconGroup.visible = !freeFlightVisuals;
      h.dropRingMesh.visible = !freeFlightVisuals;
      h.giftSpotGroup.visible = false;
      rig.skyLantern.visible = false;
      rig.lanternAge = 0;
      rig.joyTriggered = false;
      for (const hp of rig.heartBurstPool) {
        hp.active = false;
        hp.sprite.visible = false;
      }
      for (const kid of rig.kids) {
        kid.group.position.set(kid.homeX, kid.baseY, kid.homeZ);
        kid.group.rotation.y = 0;
      }
      if (rig.glbChar) {
        rig.glbChar.celebrating = false;
        if (rig.glbChar.celebrateAction && rig.glbChar.idleAction) {
          rig.glbChar.celebrateAction.stop();
          rig.glbChar.idleAction.reset().play();
        }
      }
    }
    for (const sr of starRings) {
      sr.cooldown = 0;
      sr.mesh.scale.setScalar(1);
    }
    for (const cs of collectibleStars) {
      cs.collected = false;
      cs.mesh.visible = true;
    }
  };

  let externalAttached = false;
  const attachExternalWorldAssets = (assets: ChristmasAssetBundle) => {
    if (externalAttached) return;
    externalAttached = true;

    houseRigs.forEach((rig, idx) => {
      // Place the detailed FBX gift on the porch gift spot (high quality) and
      // the CC0 Kenney present as a 238-triangle LOD (performance mode).
      const giftModel = idx % 2 === 0 ? assets.giftBox1 : assets.giftBox2;
      if (giftModel) {
        const gClone = giftModel.clone();
        gClone.scale.setScalar(0.015);
        gClone.position.set(-1.1, 0, 0.5);
        gClone.rotation.y = idx * 0.6;
        gClone.userData.giftLodHigh = true;
        gClone.visible = !performanceMode;
        rig.house.giftSpotGroup.add(gClone);
      }
      const lowGiftModel = idx % 2 === 0 ? assets.lowGiftBox1 : assets.lowGiftBox2;
      if (lowGiftModel) {
        const lowClone = lowGiftModel.clone();
        lowClone.scale.setScalar(1);
        lowClone.position.set(-1.1, 0, 0.5);
        lowClone.rotation.y = idx * 0.6;
        lowClone.userData.giftLodLow = true;
        lowClone.visible = performanceMode;
        rig.house.giftSpotGroup.add(lowClone);
      }

      // Place animated rigged GLB character waving & celebrating in the yard!
      if (assets.characters.length > 0) {
        const charSpec = assets.characters[idx % assets.characters.length];
        const cloned = SkeletonUtils.clone(charSpec.scene);
        cloned.traverse((obj) => {
          obj.frustumCulled = false;
        });
        cloned.scale.setScalar(0.76);
        cloned.position.set(idx % 2 === 0 ? -3.45 : 3.45, 0.85, 6.9);
        cloned.rotation.y = idx % 2 === 0 ? 0.25 : -0.25;
        rig.houseGroup.add(cloned);

        const mixer = new THREE.AnimationMixer(cloned);
        const waveClip =
          THREE.AnimationClip.findByName(charSpec.animations, 'Wave') ||
          THREE.AnimationClip.findByName(charSpec.animations, 'Idle') ||
          charSpec.animations[0];
        const jumpClip =
          THREE.AnimationClip.findByName(charSpec.animations, 'Jump') ||
          THREE.AnimationClip.findByName(charSpec.animations, 'Yes') ||
          waveClip;

        const idleAction = waveClip ? mixer.clipAction(waveClip) : null;
        const celebrateAction = jumpClip ? mixer.clipAction(jumpClip) : null;
        if (idleAction) {
          idleAction.time = (idx * 0.45) % 2;
          idleAction.play();
        }
        rig.glbChar = {
          root: cloned,
          mixer,
          idleAction,
          celebrateAction,
          celebrating: rig.house.delivered,
        };
        if (rig.house.delivered && celebrateAction) {
          idleAction?.stop();
          celebrateAction.play();
        }
      }
    });
  };

  const applyReplayDelivery = (houseId: number, isPerfect: boolean) => {
    const h = houses.find((hh) => hh.id === houseId);
    if (!h || h.delivered) return;
    h.delivered = true;
    h.perfectDrop = isPerfect;
    h.joyTimer = 4.2;
    h.beaconGroup.visible = false;
    h.dropRingMesh.visible = false;
    h.giftSpotGroup.visible = true;
    spawnFirework(
      new THREE.Vector3(h.position.x, h.rooftopY + 14, h.position.z),
      isPerfect ? 0xfbbf24 : undefined
    );
    if (isPerfect) {
      spawnFirework(
        new THREE.Vector3(h.position.x + 6, h.rooftopY + 18, h.position.z - 5),
        0xfb7185
      );
    }
  };

  const syncReplayState = (
    flightTime: number,
    deliveries: DeliveryRecord[],
    events: FlightEvent[],
    isJumpCut: boolean
  ) => {
    if (isJumpCut) {
      for (const fw of fireworks) {
        fw.active = false;
        fw.points.visible = false;
      }
      for (const rig of houseRigs) {
        const rec = deliveries.find((d) => d.houseId === rig.house.id);
        const alreadyDelivered = rec ? rec.t <= flightTime : false;
        rig.house.delivered = alreadyDelivered;
        rig.house.perfectDrop = Boolean(rec?.isPerfect);
        rig.house.joyTimer = 0;
        rig.house.beaconGroup.visible = !freeFlightVisuals && !alreadyDelivered;
        rig.house.dropRingMesh.visible = !freeFlightVisuals && !alreadyDelivered;
        rig.house.giftSpotGroup.visible = alreadyDelivered;
        rig.joyTriggered = alreadyDelivered;
        rig.skyLantern.visible = false;
        for (const hp of rig.heartBurstPool) {
          hp.active = false;
          hp.sprite.visible = false;
        }
        for (const kid of rig.kids) {
          kid.group.position.set(
            alreadyDelivered ? kid.porchX : kid.homeX,
            kid.baseY,
            alreadyDelivered ? kid.porchZ : kid.homeZ
          );
        }
        if (rig.glbChar) {
          rig.glbChar.celebrating = alreadyDelivered;
          if (alreadyDelivered && rig.glbChar.celebrateAction) {
            rig.glbChar.idleAction?.stop();
            rig.glbChar.celebrateAction.reset().play();
          } else if (!alreadyDelivered && rig.glbChar.idleAction) {
            rig.glbChar.celebrateAction?.stop();
            rig.glbChar.idleAction.reset().play();
          }
        }
      }
    }

    // Sync collectible stars visibility to current replay flightTime
    for (const cs of collectibleStars) {
      const ev = events.find((e) => e.type === 'star' && e.targetId === cs.id);
      const collectedNow = ev ? ev.t <= flightTime : false;
      cs.collected = collectedNow;
      cs.mesh.visible = !collectedNow;
    }

    // Animate any active falling parachute gifts in flightTime window [launchTime, t)
    for (const rg of replayChutePool) {
      rg.visible = false;
    }
    let chuteIdx = 0;
    for (const d of deliveries) {
      if (chuteIdx >= replayChutePool.length) break;
      if (flightTime >= d.launchTime && flightTime < d.t) {
        const house = houses.find((hh) => hh.id === d.houseId);
        if (!house) continue;
        const span = Math.max(0.1, d.t - d.launchTime);
        const p = THREE.MathUtils.clamp((flightTime - d.launchTime) / span, 0, 1);
        _chuteStart.set(d.startX, d.startY, d.startZ);
        _chuteEnd.set(house.yardCenter.x, house.position.y + 1.6, house.yardCenter.z);
        const rg = replayChutePool[chuteIdx++];
        rg.visible = true;
        rg.position.lerpVectors(_chuteStart, _chuteEnd, p);
        rg.position.y += Math.sin(p * Math.PI) * 5.2;
        rg.rotation.y = flightTime * 3.2;
        rg.rotation.z = Math.sin(p * Math.PI * 3) * 0.14;
      }
    }
  };

  const setStudioShadowMode = (enabled: boolean) => {
    studioDetail = enabled;
    terrainMesh.receiveShadow = enabled;
    agulhasMesh.castShadow = enabled;
    agulhasMesh.receiveShadow = enabled;
    bridgeGroup.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = enabled;
        c.receiveShadow = enabled;
      }
    });
    for (const rig of houseRigs) {
      rig.houseGroup.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          if (m === rig.house.dropRingMesh) return;
          const mat = m.material as THREE.Material;
          if ((mat as THREE.MeshBasicMaterial).blending === THREE.AdditiveBlending) return;
          m.castShadow = enabled;
          m.receiveShadow = enabled;
        }
      });
    }
  };

  const getTerrainHeight = (x: number, z: number): number => {
    const baseH = getMantiqueiraHeight(x, z);
    const dPeak = Math.hypot(x + 95, z + 150);
    if (dPeak < 110) {
      return baseH + Math.exp(-Math.pow(dPeak / 50, 2)) * 54;
    }
    return baseH;
  };

  const landmarks: WorldLandmark[] = [
    {
      id: 'agulhas-negras',
      kind: 'peak',
      position: new THREE.Vector3(-95, getTerrainHeight(-95, -150) + 10, -150),
      radius: 150,
    },
    {
      id: 'cachoeira-veu-de-prata',
      kind: 'waterfall',
      position: new THREE.Vector3(-32, getTerrainHeight(-32, -62) + 3.5, -62),
      radius: 70,
    },
    {
      id: 'ponte-rio-das-pedras',
      kind: 'bridge',
      position: new THREE.Vector3(110, 9.2, 95),
      radius: 70,
    },
    {
      id: 'lagoa-do-vale',
      kind: 'lake',
      position: new THREE.Vector3(110, 4.9, 95),
      radius: 85,
    },
    {
      id: 'vale-da-mantiqueira',
      kind: 'village',
      position: new THREE.Vector3(0, 12, 0),
      radius: 320,
    },
  ];

  return {
    root,
    circuitCurve,
    circuitPoints,
    houses,
    landmarks,
    starRings,
    collectibleStars,
    attachExternalWorldAssets,
    applyReplayDelivery,
    syncReplayState,
    setStudioShadowMode,
    setPerformanceMode,
    setFreeFlightVisuals,
    setHighlightedRingId,
    getTerrainHeight,
    spawnFirework,
    update,
    resetTargets,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
