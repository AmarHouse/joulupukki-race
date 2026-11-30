import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface AnimatedGlbCharacter {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface ChristmasAssetBundle {
  atlasTexture: THREE.Texture | null;
  atlasMaterial: THREE.MeshStandardMaterial | null;
  sleighModel: THREE.Group | null;
  santaModel: THREE.Group | null;
  reindeerModel: THREE.Group | null;
  giftBox1: THREE.Group | null;
  giftBox2: THREE.Group | null;
  giftSack: THREE.Group | null;
  characters: AnimatedGlbCharacter[];
  dispose: () => void;
}

const BASE_PATH = '/assets/christmas';

const GLB_CHARACTER_FILES = [
  'person_cc0-female-character-808.glb',
  'person_cc0-female-character-809.glb',
  'Person_cc0-male-character-810.glb',
  'person_cc0-male-character-811.glb',
];

function applyAtlasMaterial(obj: THREE.Object3D, mat: THREE.Material) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.material = mat;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    }
  });
}

export async function loadChristmasAssets(): Promise<ChristmasAssetBundle> {
  const disposables: Array<{ dispose: () => void }> = [];

  const texLoader = new THREE.TextureLoader();
  const fbxLoader = new FBXLoader();
  const gltfLoader = new GLTFLoader();

  const loadTexture = (url: string) =>
    new Promise<THREE.Texture>((resolve, reject) => {
      texLoader.load(url, resolve, undefined, reject);
    });

  const loadFbx = (url: string) =>
    new Promise<THREE.Group>((resolve, reject) => {
      fbxLoader.load(url, resolve, undefined, reject);
    });

  const loadGlb = (url: string) =>
    new Promise<AnimatedGlbCharacter>((resolve, reject) => {
      gltfLoader.load(
        url,
        (gltf) => {
          gltf.scene.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.castShadow = false;
              mesh.receiveShadow = false;
            }
          });
          resolve({ scene: gltf.scene, animations: gltf.animations });
        },
        undefined,
        reject
      );
    });

  let atlasTexture: THREE.Texture | null = null;
  let atlasMaterial: THREE.MeshStandardMaterial | null = null;

  try {
    atlasTexture = await loadTexture(`${BASE_PATH}/WBA_GradientAtlas_Christmas_v1.png`);
    atlasTexture.colorSpace = THREE.SRGBColorSpace;
    atlasTexture.minFilter = THREE.LinearMipmapLinearFilter;
    atlasTexture.magFilter = THREE.LinearFilter;
    disposables.push(atlasTexture);

    atlasMaterial = new THREE.MeshStandardMaterial({
      map: atlasTexture,
      roughness: 0.44,
      metalness: 0.08,
    });
    disposables.push(atlasMaterial);
  } catch {
    atlasMaterial = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.48,
      metalness: 0.1,
    });
    disposables.push(atlasMaterial);
  }

  const [
    sleighRes,
    santaRes,
    reindeerRes,
    gift1Res,
    gift2Res,
    sackRes,
    ...charResults
  ] = await Promise.allSettled([
    loadFbx(`${BASE_PATH}/WBA_Vehicle_SantaSleigh.fbx`),
    loadFbx(`${BASE_PATH}/WBA_Character_Santa.fbx`),
    loadFbx(`${BASE_PATH}/WBA_Character_Reindeer.fbx`),
    loadFbx(`${BASE_PATH}/WBA_Prop_GiftBox_01.fbx`),
    loadFbx(`${BASE_PATH}/WBA_Prop_GiftBox_02.fbx`),
    loadFbx(`${BASE_PATH}/WBA_Prop_GiftSack.fbx`),
    ...GLB_CHARACTER_FILES.map((file) => loadGlb(`${BASE_PATH}/${file}`)),
  ]);

  const prepFbx = (res: PromiseSettledResult<THREE.Group>): THREE.Group | null => {
    if (res.status !== 'fulfilled') return null;
    if (atlasMaterial) applyAtlasMaterial(res.value, atlasMaterial);
    res.value.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        disposables.push((c as THREE.Mesh).geometry);
      }
    });
    return res.value;
  };

  const characters: AnimatedGlbCharacter[] = [];
  for (const res of charResults) {
    if (res.status === 'fulfilled') {
      res.value.scene.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const mesh = c as THREE.Mesh;
          disposables.push(mesh.geometry);
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => disposables.push(m));
        }
      });
      characters.push(res.value);
    }
  }

  return {
    atlasTexture,
    atlasMaterial,
    sleighModel: prepFbx(sleighRes),
    santaModel: prepFbx(santaRes),
    reindeerModel: prepFbx(reindeerRes),
    giftBox1: prepFbx(gift1Res),
    giftBox2: prepFbx(gift2Res),
    giftSack: prepFbx(sackRes),
    characters,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
