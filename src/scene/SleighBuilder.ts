import * as THREE from 'three';
import { ChristmasAssetBundle } from './ChristmasAssetLoader';

export interface ReindeerRig {
  group: THREE.Group;
  frontLeftLeg: THREE.Group;
  frontRightLeg: THREE.Group;
  backLeftLeg: THREE.Group;
  backRightLeg: THREE.Group;
  headGroup: THREE.Group;
  phaseOffset: number;
  baseLocalPos: THREE.Vector3;
}

export interface SleighAssembly {
  root: THREE.Group;
  sleighBodyGroup: THREE.Group;
  santaGroup: THREE.Group;
  reindeers: ReindeerRig[];
  giftMeshes: THREE.Group[];
  trailPoints: THREE.Points;
  attachExternalAssets: (assets: ChristmasAssetBundle) => void;
  updateAnimation: (
    time: number,
    speedNorm: number,
    steerInput: number,
    pitchInput: number,
    isBoosting: boolean,
    worldPos: THREE.Vector3,
    worldForward: THREE.Vector3,
    dt: number,
    rollAngle?: number
  ) => void;
  setRemainingGiftRatio: (ratio: number) => void;
  setStudioShadowMode: (enabled: boolean) => void;
  setPerformanceMode: (enabled: boolean) => void;
  resetTrail: () => void;
  dispose: () => void;
}

export function buildJoulupukkiSleigh(glowTexture: THREE.Texture): SleighAssembly {
  const root = new THREE.Group();
  const rollPivot = new THREE.Group();
  root.add(rollPivot);
  const disposables: Array<{ dispose: () => void }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Materials with calibrated PBR contrast
  const sleighRedMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      roughness: 0.24,
      metalness: 0.15,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
    })
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5b82e,
      roughness: 0.22,
      metalness: 0.78,
      emissive: 0x6b4200,
      emissiveIntensity: 0.42,
    })
  );
  const velvetMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x065f46,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a2511,
      roughness: 0.65,
      metalness: 0.05,
    })
  );
  const furWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const santaSkinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4c2a1,
      roughness: 0.68,
      metalness: 0.0,
    })
  );
  const blackBootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.42,
      metalness: 0.18,
    })
  );
  const lanternGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffae0,
      emissive: 0xffb703,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );

  // ---------------------------------------------------------------------------
  // 1. SLEIGH BODY GROUP (Forward = -Z in Three.js local space)
  // ---------------------------------------------------------------------------
  const sleighBodyGroup = new THREE.Group();
  rollPivot.add(sleighBodyGroup);
  const proceduralHullGroup = new THREE.Group();
  sleighBodyGroup.add(proceduralHullGroup);

  // Sculpted side panels using beveled ExtrudeGeometry
  const sideShape = new THREE.Shape();
  sideShape.moveTo(-2.1, 0.35);
  sideShape.quadraticCurveTo(-2.35, 1.05, -1.65, 1.55);
  sideShape.lineTo(-0.9, 1.48);
  sideShape.quadraticCurveTo(-0.35, 0.95, 0.25, 0.85);
  sideShape.quadraticCurveTo(1.15, 0.82, 1.55, 1.32);
  sideShape.quadraticCurveTo(1.95, 1.58, 2.05, 1.15);
  sideShape.quadraticCurveTo(1.85, 0.45, 1.15, 0.35);
  sideShape.closePath();

  const sideGeo = trackGeo(
    new THREE.ExtrudeGeometry(sideShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
    })
  );
  // Rotate so shape X maps to +Z (back) -> -Z (front)
  sideGeo.rotateY(Math.PI / 2);

  const leftPanel = new THREE.Mesh(sideGeo, sleighRedMat);
  leftPanel.position.set(-0.92, 0, 0);
  leftPanel.castShadow = true;
  proceduralHullGroup.add(leftPanel);

  const rightPanel = new THREE.Mesh(sideGeo, sleighRedMat);
  rightPanel.position.set(0.8, 0, 0);
  rightPanel.castShadow = true;
  proceduralHullGroup.add(rightPanel);

  // Sleigh Deck & Curved Front Dash
  const floorDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.16, 3.5)), darkWoodMat);
  floorDeck.position.set(0, 0.36, 0.12);
  floorDeck.castShadow = true;
  proceduralHullGroup.add(floorDeck);

  const frontCowl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.92, 0.92, 1.76, 16, 1, false, 0, Math.PI)),
    sleighRedMat
  );
  frontCowl.rotation.z = Math.PI / 2;
  frontCowl.rotation.y = Math.PI / 2;
  frontCowl.position.set(0, 0.82, -1.35);
  frontCowl.scale.set(0.65, 1, 0.72);
  proceduralHullGroup.add(frontCowl);

  // Gold Rim Trim Arch on Front Cowl + Golden Star Crest
  const goldTrimRail = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.88, 0.055, 10, 24, Math.PI)),
    goldTrimMat
  );
  goldTrimRail.position.set(0, 1.24, -1.55);
  goldTrimRail.rotation.x = -0.38;
  proceduralHullGroup.add(goldTrimRail);

  const cowlCrest = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.16, 0)), goldTrimMat);
  cowlCrest.scale.set(1, 1, 0.45);
  cowlCrest.position.set(0, 1.02, -1.96);
  proceduralHullGroup.add(cowlCrest);

  // Ornamental Golden Side Trim Rails along Sleigh Panels
  for (const xSide of [-0.95, 0.95]) {
    const sideTrimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xSide, 1.44, -1.58),
      new THREE.Vector3(xSide, 0.94, -0.3),
      new THREE.Vector3(xSide, 0.88, 0.8),
      new THREE.Vector3(xSide, 1.34, 1.68),
    ]);
    const sideTrimMesh = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(sideTrimCurve, 20, 0.036, 6, false)),
      goldTrimMat
    );
    proceduralHullGroup.add(sideTrimMesh);
  }

  // Plush Velvet Seat & Backrest
  const seatCushion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.54, 0.26, 0.88)), velvetMat);
  seatCushion.position.set(0, 0.56, -0.3);
  proceduralHullGroup.add(seatCushion);

  const backRest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.85, 0.24)), velvetMat);
  backRest.position.set(0, 0.96, 0.16);
  backRest.rotation.x = -0.18;
  proceduralHullGroup.add(backRest);

  // Curved Golden Runners (Left & Right TubeGeometry)
  for (const xSide of [-0.84, 0.84]) {
    const runnerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xSide, 0.12, 2.15),
      new THREE.Vector3(xSide, 0.02, 1.2),
      new THREE.Vector3(xSide, 0.02, -1.1),
      new THREE.Vector3(xSide, 0.34, -1.95),
      new THREE.Vector3(xSide, 0.86, -2.35),
      new THREE.Vector3(xSide, 1.05, -2.1),
    ]);
    const runnerMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(runnerCurve, 28, 0.055, 8, false)), goldTrimMat);
    runnerMesh.castShadow = true;
    proceduralHullGroup.add(runnerMesh);

    // Vertical Struts connecting runner to sleigh bed
    for (const zStrut of [-0.95, 0.2, 1.35]) {
      const strut = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 8)), goldTrimMat);
      strut.position.set(xSide, 0.2, zStrut);
      proceduralHullGroup.add(strut);
    }
  }

  // Front Warm Lantern on the Sleigh Bow
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, 1.35, -2.02);
  const lanternCore = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 12, 10)), lanternGlowMat);
  const lanternCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 0.14, 8)), goldTrimMat);
  lanternCap.position.y = 0.15;

  lanternGroup.add(lanternCore, lanternCap);
  sleighBodyGroup.add(lanternGroup);

  const sleighLight = new THREE.PointLight(0xffbe55, 5.5, 22, 1.6);
  sleighLight.position.set(0, 1.6, -2.1);
  sleighBodyGroup.add(sleighLight);

  // ---------------------------------------------------------------------------
  // 2. CARGO SACK & COLORFUL PRESENTS PILE
  // ---------------------------------------------------------------------------
  const sackMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.75, 16, 14)), sleighRedMat);
  sackMesh.scale.set(1.05, 0.85, 1.15);
  sackMesh.position.set(0, 0.92, 1.15);
  sleighBodyGroup.add(sackMesh);

  const giftColors = [0x10b981, 0xf59e0b, 0x3b82f6, 0xec4899, 0xef4444, 0x8b5cf6, 0x14b8a6, 0xfacc15];
  const giftMeshes: THREE.Group[] = [];
  const giftPositions: Array<[number, number, number, number, number]> = [
    [-0.36, 1.15, 0.82, 0.44, 0.25],
    [0.34, 1.18, 0.86, 0.4, -0.35],
    [0.0, 1.36, 1.08, 0.48, 0.12],
    [-0.35, 1.12, 1.42, 0.38, -0.2],
    [0.32, 1.14, 1.44, 0.42, 0.4],
    [0.02, 1.68, 1.25, 0.36, -0.15],
    [-0.18, 1.54, 0.78, 0.32, 0.3],
    [0.24, 1.56, 1.46, 0.34, -0.4],
  ];

  giftPositions.forEach(([gx, gy, gz, size, rotY], idx) => {
    const gGroup = new THREE.Group();
    gGroup.position.set(gx, gy, gz);
    gGroup.rotation.y = rotY;
    gGroup.rotation.z = (idx % 2 === 0 ? 1 : -1) * 0.08;

    const boxMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: giftColors[idx % giftColors.length],
        roughness: 0.36,
        metalness: 0.1,
      })
    );
    const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(size, size * 0.82, size)), boxMat);
    box.castShadow = true;
    gGroup.add(box);

    const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(size * 1.1, size * 0.2, size * 1.1)), boxMat);
    lid.position.y = size * 0.36;
    gGroup.add(lid);

    const ribbonA = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(size * 1.12, size * 0.94, size * 0.17)),
      goldTrimMat
    );
    const ribbonB = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(size * 0.17, size * 0.94, size * 1.12)),
      goldTrimMat
    );
    const bowA = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(size * 0.16, size * 0.045, 6, 12)), goldTrimMat);
    bowA.position.set(-size * 0.12, size * 0.52, 0);
    bowA.rotation.z = 0.45;
    const bowB = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(size * 0.16, size * 0.045, 6, 12)), goldTrimMat);
    bowB.position.set(size * 0.12, size * 0.52, 0);
    bowB.rotation.z = -0.45;
    gGroup.add(ribbonA, ribbonB, bowA, bowB);

    sleighBodyGroup.add(gGroup);
    giftMeshes.push(gGroup);
  });

  // ---------------------------------------------------------------------------
  // 3. JOULUPUKKI (PAPAI NOEL)
  // ---------------------------------------------------------------------------
  const santaGroup = new THREE.Group();
  santaGroup.position.set(0, 0.72, -0.26);
  sleighBodyGroup.add(santaGroup);

  // Coat torso
  const torso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 0.76, 14)), sleighRedMat);
  torso.position.y = 0.36;
  torso.castShadow = true;
  santaGroup.add(torso);

  // Belt + gold buckle
  const belt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.41, 0.42, 0.12, 14)), blackBootMat);
  belt.position.y = 0.24;
  santaGroup.add(belt);

  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.08)), goldTrimMat);
  buckle.position.set(0, 0.24, -0.4);
  santaGroup.add(buckle);

  // White fur shoulder trim
  const furCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.31, 0.085, 8, 16)), furWhiteMat);
  furCollar.rotation.x = Math.PI / 2;
  furCollar.position.y = 0.72;
  santaGroup.add(furCollar);

  // Head
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 12)), santaSkinMat);
  head.position.y = 0.94;
  santaGroup.add(head);

  // Fluffy beard, mustache, eyes & rosy cheeks
  const beard = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.24, 0.38, 12)), furWhiteMat);
  beard.rotation.x = Math.PI - 0.2;
  beard.position.set(0, 0.74, -0.15);
  santaGroup.add(beard);

  for (const side of [-1, 1]) {
    const mustacheWing = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.042, 0.1, 4, 6)), furWhiteMat);
    mustacheWing.rotation.z = Math.PI / 2 - side * 0.24;
    mustacheWing.position.set(side * 0.08, 0.89, -0.22);
    santaGroup.add(mustacheWing);

    const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.025, 6, 6)), blackBootMat);
    eye.position.set(side * 0.085, 0.99, -0.215);
    santaGroup.add(eye);
  }

  // Red Nose + Hat
  const noseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.4 }));
  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.046, 8, 8)), noseMat);
  nose.position.set(0, 0.94, -0.245);
  santaGroup.add(nose);

  const hatBrim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.065, 8, 16)), furWhiteMat);
  hatBrim.rotation.x = Math.PI / 2 + 0.18;
  hatBrim.position.set(0, 1.1, 0.02);
  santaGroup.add(hatBrim);

  const hatCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.22, 0.52, 12)), sleighRedMat);
  hatCone.position.set(0, 1.32, 0.12);
  hatCone.rotation.x = 0.42; // Swept back by tropical night breeze!
  santaGroup.add(hatCone);

  const hatPom = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.075, 10, 8)), furWhiteMat);
  hatPom.position.set(0, 1.52, 0.24);
  santaGroup.add(hatPom);

  // Arms, White Fur Cuffs & Dark Mittens holding reins
  for (const xArm of [-0.36, 0.36]) {
    const arm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.095, 0.34, 4, 8)), sleighRedMat);
    arm.position.set(xArm, 0.56, -0.22);
    arm.rotation.x = Math.PI / 2.6;
    arm.rotation.z = xArm < 0 ? -0.25 : 0.25;
    santaGroup.add(arm);

    const cuff = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.09, 0.038, 6, 12)), furWhiteMat);
    cuff.position.set(xArm * 0.84, 0.54, -0.39);
    cuff.rotation.x = 0.4;
    santaGroup.add(cuff);

    const mitten = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 8, 8)), blackBootMat);
    mitten.position.set(xArm * 0.78, 0.54, -0.47);
    santaGroup.add(mitten);
  }

  // ---------------------------------------------------------------------------
  // 4. FOUR FLYING MAGICAL REINDEER (2x2 FORMATION)
  // ---------------------------------------------------------------------------
  const reindeerBrownMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c4a2d,
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  const reindeerLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc29b75,
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  const antlerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6bfa3,
      roughness: 0.58,
      metalness: 0.05,
    })
  );
  const rudolphNoseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2244,
      emissive: 0xff1133,
      emissiveIntensity: 3.2,
      roughness: 0.2,
    })
  );

  const reindeers: ReindeerRig[] = [];
  const formation: Array<{ x: number; y: number; z: number; isRudolph: boolean; phase: number }> = [
    { x: -0.95, y: 0.58, z: -4.4, isRudolph: false, phase: 0.0 },
    { x: 0.95, y: 0.58, z: -4.4, isRudolph: false, phase: 1.5 },
    { x: -0.95, y: 0.72, z: -7.2, isRudolph: false, phase: 0.75 },
    { x: 0.95, y: 0.72, z: -7.2, isRudolph: true, phase: 2.25 },
  ];

  const makeLeg = (x: number, y: number, z: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(x, y, z);
    const upper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.05, 0.45, 7)), reindeerBrownMat);
    upper.position.y = -0.22;
    const hoof = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 7)), blackBootMat);
    hoof.position.y = -0.45;
    legPivot.add(upper, hoof);
    return legPivot;
  };

  for (const spec of formation) {
    const rGroup = new THREE.Group();
    rGroup.position.set(spec.x, spec.y, spec.z);
    rollPivot.add(rGroup);

    // Body
    const body = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.26, 0.78, 6, 10)), reindeerBrownMat);
    body.rotation.x = Math.PI / 2;
    body.castShadow = true;
    rGroup.add(body);

    // Chest cream fur
    const chest = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 10, 8)), reindeerLightMat);
    chest.position.set(0, 0.04, -0.34);
    rGroup.add(chest);

    // Harness collar with golden bell
    const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.04, 6, 12)), sleighRedMat);
    collar.position.set(0, 0.1, -0.32);
    collar.rotation.x = 0.45;
    rGroup.add(collar);

    // Festive Crimson Saddle Band + Golden Trim across Reindeer Back
    const saddleBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.275, 0.275, 0.34, 10, 1, false, -Math.PI * 0.65, Math.PI * 1.3)),
      sleighRedMat
    );
    saddleBand.rotation.x = Math.PI / 2;
    saddleBand.rotation.z = Math.PI;
    saddleBand.position.set(0, 0.03, 0.05);
    rGroup.add(saddleBand);

    const bell = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 8, 8)), goldTrimMat);
    bell.position.set(0, -0.14, -0.42);
    rGroup.add(bell);

    // Neck + Head Group
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.2, -0.36);
    rGroup.add(headGroup);

    const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.44, 8)), reindeerBrownMat);
    neck.position.set(0, 0.18, -0.08);
    neck.rotation.x = 0.38;
    headGroup.add(neck);

    const headSkull = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.17, 10, 8)), reindeerBrownMat);
    headSkull.scale.set(0.85, 0.85, 1.35);
    headSkull.position.set(0, 0.4, -0.2);
    headGroup.add(headSkull);

    // Glossy Dark Eyes + Alert Ears
    for (const side of [-1, 1]) {
      const rEye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.028, 6, 6)), blackBootMat);
      rEye.position.set(side * 0.11, 0.44, -0.31);
      headGroup.add(rEye);

      const ear = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.055, 0.17, 6)), reindeerBrownMat);
      ear.position.set(side * 0.16, 0.48, -0.09);
      ear.rotation.z = -side * 1.05;
      ear.rotation.x = 0.2;
      headGroup.add(ear);
    }

    // Nose (Rudolph glows bright red!)
    const noseMesh = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(spec.isRudolph ? 0.068 : 0.045, 8, 8)),
      spec.isRudolph ? rudolphNoseMat : blackBootMat
    );
    noseMesh.position.set(0, 0.39, -0.43);
    headGroup.add(noseMesh);

    // Antlers (Left & Right branching)
    for (const side of [-1, 1]) {
      const mainBeam = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.032, 0.44, 6)), antlerMat);
      mainBeam.position.set(side * 0.14, 0.64, -0.12);
      mainBeam.rotation.z = -side * 0.42;
      mainBeam.rotation.x = -0.25;
      headGroup.add(mainBeam);

      const tine = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 5)), antlerMat);
      tine.position.set(side * 0.2, 0.7, -0.2);
      tine.rotation.z = -side * 0.15;
      tine.rotation.x = 0.45;
      headGroup.add(tine);
    }

    // Tail
    const tail = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.07, 0.18, 6)), reindeerLightMat);
    tail.position.set(0, 0.12, 0.54);
    tail.rotation.x = 0.8;
    rGroup.add(tail);

    // 4 Articulated Legs
    const frontLeftLeg = makeLeg(-0.15, -0.12, -0.28);
    const frontRightLeg = makeLeg(0.15, -0.12, -0.28);
    const backLeftLeg = makeLeg(-0.15, -0.12, 0.28);
    const backRightLeg = makeLeg(0.15, -0.12, 0.28);
    rGroup.add(frontLeftLeg, frontRightLeg, backLeftLeg, backRightLeg);

    reindeers.push({
      group: rGroup,
      frontLeftLeg,
      frontRightLeg,
      backLeftLeg,
      backRightLeg,
      headGroup,
      phaseOffset: spec.phase,
      baseLocalPos: new THREE.Vector3(spec.x, spec.y, spec.z),
    });
  }

  // Golden Magical Reins connecting Sleigh to Reindeer
  const reinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffaa00,
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.8,
    })
  );
  for (const side of [-1, 1]) {
    const reinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.28, 1.26, -0.7),
      new THREE.Vector3(side * 0.65, 0.95, -2.5),
      new THREE.Vector3(side * 0.95, 0.78, -4.4),
      new THREE.Vector3(side * 0.95, 0.92, -7.2),
    ]);
    const reinTube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(reinCurve, 20, 0.018, 5, false)), reinMat);
    rollPivot.add(reinTube);
  }

  // ---------------------------------------------------------------------------
  // 5. STARDUST TRAIL PARTICLES (WORLD SPACE RING BUFFER)
  // ---------------------------------------------------------------------------
  const TRAIL_COUNT = 120;
  const trailPositions = new Float32Array(TRAIL_COUNT * 3);
  const trailColors = new Float32Array(TRAIL_COUNT * 3);
  const trailLife = new Float32Array(TRAIL_COUNT);
  const trailVel = new Float32Array(TRAIL_COUNT * 3);
  for (let i = 0; i < TRAIL_COUNT; i++) {
    trailLife[i] = 0;
    trailPositions[i * 3 + 1] = -999;
  }

  const trailGeo = trackGeo(new THREE.BufferGeometry());
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));

  const trailMat = trackMat(
    new THREE.PointsMaterial({
      size: 1.5,
      map: glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  const trailPoints = new THREE.Points(trailGeo, trailMat);
  trailPoints.frustumCulled = false;

  let trailCursor = 0;
  let emitAcc = 0;
  const _rightOffset = new THREE.Vector3();

  const updateAnimation = (
    time: number,
    speedNorm: number,
    steerInput: number,
    pitchInput: number,
    isBoosting: boolean,
    worldPos: THREE.Vector3,
    worldForward: THREE.Vector3,
    dt: number,
    rollAngle = 0
  ) => {
    // Subtle sleigh floating bounce, 360 barrel roll, + Santa lean into turns
    rollPivot.rotation.z = rollAngle;
    sleighBodyGroup.position.y = Math.sin(time * 3.4) * 0.06;
    santaGroup.rotation.z = THREE.MathUtils.damp(santaGroup.rotation.z, -steerInput * 0.22, 7.5, dt);
    santaGroup.rotation.x = THREE.MathUtils.damp(santaGroup.rotation.x, pitchInput * 0.14, 7.5, dt);

    // Galloping reindeer animation!
    const gallopRate = 6.5 + speedNorm * 6.0 + (isBoosting ? 4.0 : 0);
    for (const r of reindeers) {
      const p = time * gallopRate + r.phaseOffset;
      const bob = Math.sin(p) * 0.14;
      r.group.position.y = r.baseLocalPos.y + bob;
      r.group.position.x = THREE.MathUtils.damp(
        r.group.position.x,
        r.baseLocalPos.x + steerInput * (r.baseLocalPos.z < -6 ? 0.55 : 0.25),
        6.5,
        dt
      );
      r.group.rotation.x = Math.cos(p) * 0.14 + pitchInput * 0.22;
      r.group.rotation.y = THREE.MathUtils.damp(r.group.rotation.y, -steerInput * 0.22, 7.5, dt);

      // Front legs reach forward while back legs push backward
      const frontSwing = Math.sin(p) * 0.72;
      const backSwing = Math.sin(p + Math.PI * 0.85) * 0.72;
      r.frontLeftLeg.rotation.x = frontSwing;
      r.frontRightLeg.rotation.x = frontSwing * 0.9 + 0.15;
      r.backLeftLeg.rotation.x = backSwing;
      r.backRightLeg.rotation.x = backSwing * 0.9 - 0.15;
      r.headGroup.rotation.x = -Math.cos(p) * 0.1;
    }

    // Emit golden/emerald stardust from behind the sleigh runners
    emitAcc += dt * (isBoosting ? 85 : 38);
    _rightOffset.set(-worldForward.z, 0, worldForward.x).normalize();

    while (emitAcc >= 1) {
      emitAcc -= 1;
      const side = trailCursor % 2 === 0 ? -0.84 : 0.84;
      const idx = trailCursor * 3;
      trailPositions[idx] = worldPos.x - worldForward.x * 2.1 + _rightOffset.x * side + (Math.random() - 0.5) * 0.35;
      trailPositions[idx + 1] = worldPos.y + 0.15 + (Math.random() - 0.5) * 0.25;
      trailPositions[idx + 2] = worldPos.z - worldForward.z * 2.1 + _rightOffset.z * side + (Math.random() - 0.5) * 0.35;

      trailVel[idx] = (Math.random() - 0.5) * 1.4;
      trailVel[idx + 1] = (Math.random() - 0.3) * 1.1;
      trailVel[idx + 2] = (Math.random() - 0.5) * 1.4;
      trailLife[trailCursor] = 1.0;

      if (isBoosting) {
        trailColors[idx] = 0.2;
        trailColors[idx + 1] = 1.0;
        trailColors[idx + 2] = 0.65;
      } else {
        trailColors[idx] = 1.0;
        trailColors[idx + 1] = 0.82;
        trailColors[idx + 2] = 0.32;
      }

      trailCursor = (trailCursor + 1) % TRAIL_COUNT;
    }

    for (let i = 0; i < TRAIL_COUNT; i++) {
      if (trailLife[i] > 0) {
        trailLife[i] = Math.max(0, trailLife[i] - dt * 1.25);
        const idx = i * 3;
        trailPositions[idx] += trailVel[idx] * dt;
        trailPositions[idx + 1] += trailVel[idx + 1] * dt;
        trailPositions[idx + 2] += trailVel[idx + 2] * dt;
        const fade = trailLife[i];
        const colorDecay = Math.pow(0.96 + 0.04 * fade, dt * 60);
        trailColors[idx] *= colorDecay;
        trailColors[idx + 1] *= colorDecay;
        trailColors[idx + 2] *= colorDecay;
        if (fade <= 0.01) trailPositions[idx + 1] = -999;
      }
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;
  };

  const setRemainingGiftRatio = (ratio: number) => {
    const visibleCount = Math.max(1, Math.ceil(ratio * giftMeshes.length));
    giftMeshes.forEach((g, idx) => {
      g.visible = idx < visibleCount;
    });
  };

  let assetsAttached = false;
  let externalSleigh: THREE.Group | null = null;
  let externalSanta: THREE.Group | null = null;
  let externalSack: THREE.Group | null = null;
  const externalReindeer: Array<THREE.Group | null> = [];
  const lowReindeerModels: Array<THREE.Group | null> = [];
  const rudolphParts: THREE.Object3D[] = [];
  let proceduralSantaParts: THREE.Object3D[] = [];
  const proceduralReindeerParts: THREE.Object3D[][] = [];
  let performanceMode = false;

  const attachExternalAssets = (assets: ChristmasAssetBundle) => {
    if (assetsAttached) return;
    assetsAttached = true;

    if (assets.sleighModel) {
      proceduralHullGroup.visible = false;
      const model = assets.sleighModel.clone();
      model.scale.setScalar(0.0148);
      model.rotation.y = Math.PI;
      model.position.set(0, 0.06, 0);
      sleighBodyGroup.add(model);
      externalSleigh = model;
    }

    if (assets.santaModel) {
      proceduralSantaParts = santaGroup.children.slice();
      proceduralSantaParts.forEach((c) => {
        c.visible = false;
      });
      const santa = assets.santaModel.clone();
      santa.scale.setScalar(0.0108);
      santa.rotation.y = Math.PI;
      santa.position.set(0, -0.1, 0.06);
      santaGroup.add(santa);
      externalSanta = santa;
    }

    if (assets.giftSack) {
      sackMesh.visible = false;
      const sack = assets.giftSack.clone();
      sack.scale.setScalar(0.012);
      sack.position.set(0, 0.45, 1.12);
      sleighBodyGroup.add(sack);
      externalSack = sack;
    }

    reindeers.forEach((r, idx) => {
      proceduralReindeerParts[idx] = r.group.children.slice();
      r.group.children.forEach((c) => {
        c.visible = false;
      });

      if (assets.reindeerModel) {
        const deer = assets.reindeerModel.clone();
        deer.scale.setScalar(0.0112);
        deer.rotation.y = Math.PI;
        deer.position.set(0, -0.58, 0);
        r.group.add(deer);
        externalReindeer[idx] = deer;
      }

      if (assets.lowReindeer) {
        // CC0 Kenney reindeer (870 tris) used only in performance mode.
        const lowDeer = assets.lowReindeer.clone();
        lowDeer.rotation.y = 0;
        lowDeer.position.set(0, 0, 0);
        lowDeer.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(lowDeer);
        const size = bounds.getSize(new THREE.Vector3());
        const scale = 1.65 / Math.max(0.001, size.y);
        lowDeer.scale.setScalar(scale);
        lowDeer.updateMatrixWorld(true);
        const scaledBounds = new THREE.Box3().setFromObject(lowDeer);
        lowDeer.position.y -= scaledBounds.min.y;
        lowDeer.visible = false;
        r.group.add(lowDeer);
        lowReindeerModels[idx] = lowDeer;
      }

      if (idx === 3) {
        const rNose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 8, 8)), rudolphNoseMat);
        rNose.position.set(0, 0.74, -0.74);
        const rGlow = new THREE.Sprite(
          trackMat(
            new THREE.SpriteMaterial({
              map: glowTexture,
              color: 0xff2244,
              transparent: true,
              opacity: 0.85,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          )
        );
        rGlow.position.set(0, 0.74, -0.78);
        rGlow.scale.set(0.65, 0.65, 1);
        r.group.add(rNose, rGlow);
        rudolphParts.push(rNose, rGlow);
      }
    });

    setPerformanceMode(performanceMode);
  };

  const setPerformanceMode = (enabled: boolean) => {
    performanceMode = enabled;
    if (!assetsAttached) return;

    // Keep the detailed FBX sleigh/Santa/sack in both modes: they are only a
    // few draw calls. The performance win comes from the 4 reindeer and gifts.
    if (externalSleigh) {
      externalSleigh.visible = true;
      proceduralHullGroup.visible = false;
    }
    if (externalSanta) {
      externalSanta.visible = true;
      proceduralSantaParts.forEach((part) => {
        part.visible = false;
      });
    }
    if (externalSack) {
      externalSack.visible = true;
      sackMesh.visible = false;
    }

    reindeers.forEach((r, idx) => {
      const high = externalReindeer[idx];
      const low = lowReindeerModels[idx];
      if (high) high.visible = !enabled;
      if (low) low.visible = enabled;
      if (enabled && !low) {
        for (const part of proceduralReindeerParts[idx] ?? []) part.visible = true;
      }
    });

    // The procedural Rudolph nose would float on the Kenney model.
    for (const part of rudolphParts) part.visible = !enabled;
  };

  const setStudioShadowMode = (enabled: boolean) => {
    rollPivot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).castShadow = enabled;
      }
    });
  };

  const resetTrail = () => {
    for (let i = 0; i < TRAIL_COUNT; i++) {
      trailLife[i] = 0;
      trailPositions[i * 3 + 1] = -999;
    }
    trailGeo.attributes.position.needsUpdate = true;
  };

  return {
    root,
    sleighBodyGroup,
    santaGroup,
    reindeers,
    giftMeshes,
    trailPoints,
    attachExternalAssets,
    updateAnimation,
    setRemainingGiftRatio,
    setStudioShadowMode,
    setPerformanceMode,
    resetTrail,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
