import * as THREE from 'three';
import type {
  RunCollectibleKind,
  RunCosmeticItem,
  RunObstacleKind,
  RunPowerUpType,
} from './runTypes';
import { LANE_WIDTH } from './runSpawner';

export const CHUNK_LENGTH = 26;
export const TRACK_WIDTH = LANE_WIDTH * 3 + 1.55; // ~8.6m wide fantasy causeway

export interface BiomeDefinition {
  id: 'whispering-forest' | 'crystal-bridge' | 'citadel-approach';
  name: string;
  fogColor: number;
  skyTop: number;
  skyHorizon: number;
  glowAccent: number;
}

export const KINGDOM_BIOMES: BiomeDefinition[] = [
  {
    id: 'whispering-forest',
    name: 'Whispering Mana Forest',
    fogColor: 0x16122d,
    skyTop: 0x0b081b,
    skyHorizon: 0x3b2a66,
    glowAccent: 0xa855f7,
  },
  {
    id: 'crystal-bridge',
    name: 'Starfall River Bridge',
    fogColor: 0x101c34,
    skyTop: 0x070d20,
    skyHorizon: 0x264875,
    glowAccent: 0x38bdf8,
  },
  {
    id: 'citadel-approach',
    name: 'Ancient Citadel Causeway',
    fogColor: 0x1f142e,
    skyTop: 0x0e071a,
    skyHorizon: 0x52316b,
    glowAccent: 0xf4b942,
  },
];

export interface SharedRunMaterials {
  cobble: THREE.MeshStandardMaterial;
  cobbleBridge: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  mossRock: THREE.MeshStandardMaterial;
  stoneWall: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  woodCrate: THREE.MeshStandardMaterial;
  foliageGlowViolet: THREE.MeshStandardMaterial;
  foliageGlowCyan: THREE.MeshStandardMaterial;
  foliageForest: THREE.MeshStandardMaterial;
  crystalViolet: THREE.MeshStandardMaterial;
  crystalCyan: THREE.MeshStandardMaterial;
  crystalGold: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  river: THREE.MeshStandardMaterial;
  waterfall: THREE.MeshBasicMaterial;
  runeLine: THREE.MeshBasicMaterial;
  barrierEnergy: THREE.MeshBasicMaterial;
  shadowBody: THREE.MeshStandardMaterial;
  shadowEye: THREE.MeshBasicMaterial;
  lanternGlow: THREE.MeshBasicMaterial;
  cloud: THREE.MeshBasicMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  options?: { repeatX?: number; repeatY?: number; srgb?: boolean; maxAniso?: number }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (options?.repeatX || options?.repeatY) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  if (options?.srgb !== false) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (options?.maxAniso) {
    tex.anisotropy = options.maxAniso;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createSharedRunMaterials(maxAniso = 4): SharedRunMaterials {
  const textures: THREE.Texture[] = [];

  const cobbleTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#252138';
      ctx.fillRect(0, 0, s, s);
      // Flagstone pattern
      const rows = 6;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const cols = 4;
        const cw = s / cols;
        const off = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off + 3;
          const y = r * rh + 3;
          const shade = 48 + ((r * 19 + c * 31 + 100) % 24);
          ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade + 22})`;
          ctx.fillRect(x, y, cw - 6, rh - 6);
          // subtle top bevel highlight
          ctx.fillStyle = 'rgba(180, 160, 255, 0.08)';
          ctx.fillRect(x, y, cw - 6, 4);
        }
      }
      // Subtle lane guide sheen
      ctx.fillStyle = 'rgba(168, 85, 247, 0.14)';
      ctx.fillRect(s * 0.32, 0, 3, s);
      ctx.fillRect(s * 0.68, 0, 3, s);
    },
    { repeatX: 1, repeatY: 3, maxAniso }
  );
  textures.push(cobbleTex);

  const barkTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#2f201a';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 36; i++) {
        const x = (i * 17) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(20,12,10,0.45)' : 'rgba(92,62,48,0.35)';
        ctx.fillRect(x, 0, 4 + (i % 4), s);
      }
    },
    { repeatX: 1, repeatY: 2, maxAniso }
  );
  textures.push(barkTex);

  const crateTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#5c3c24';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#331e10';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, s - 10, s - 10);
      ctx.beginPath();
      ctx.moveTo(10, 10);
      ctx.lineTo(s - 10, s - 10);
      ctx.moveTo(s - 10, 10);
      ctx.lineTo(10, s - 10);
      ctx.stroke();
      ctx.fillStyle = 'rgba(168, 85, 247, 0.12)';
      ctx.fillRect(28, 28, s - 56, s - 56);
    },
    { maxAniso }
  );
  textures.push(crateTex);

  const waterfallTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#a5f3fc');
      g.addColorStop(0.5, '#38bdf8');
      g.addColorStop(1, '#1d4ed8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      for (let i = 0; i < 12; i++) {
        const x = (i * 19 + 5) % s;
        ctx.fillRect(x, (i * 23) % s, 5, 36);
      }
    },
    { repeatX: 1, repeatY: 2, maxAniso }
  );
  textures.push(waterfallTex);

  const materials: SharedRunMaterials = {
    cobble: new THREE.MeshStandardMaterial({
      map: cobbleTex,
      roughness: 0.86,
      metalness: 0.08,
    }),
    cobbleBridge: new THREE.MeshStandardMaterial({
      map: cobbleTex,
      color: 0xb9b0e0,
      roughness: 0.72,
      metalness: 0.18,
    }),
    grass: new THREE.MeshStandardMaterial({
      color: 0x1d2b30,
      roughness: 0.94,
      metalness: 0.02,
    }),
    mossRock: new THREE.MeshStandardMaterial({
      color: 0x433d57,
      roughness: 0.9,
      metalness: 0.06,
    }),
    stoneWall: new THREE.MeshStandardMaterial({
      color: 0x52496e,
      roughness: 0.82,
      metalness: 0.12,
    }),
    stoneDark: new THREE.MeshStandardMaterial({
      color: 0x26203a,
      roughness: 0.88,
      metalness: 0.14,
    }),
    bark: new THREE.MeshStandardMaterial({
      map: barkTex,
      roughness: 0.92,
      metalness: 0.02,
    }),
    woodCrate: new THREE.MeshStandardMaterial({
      map: crateTex,
      roughness: 0.84,
      metalness: 0.05,
    }),
    foliageGlowViolet: new THREE.MeshStandardMaterial({
      color: 0x6d28d9,
      emissive: 0x9333ea,
      emissiveIntensity: 0.72,
      roughness: 0.62,
      metalness: 0.05,
    }),
    foliageGlowCyan: new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.65,
      roughness: 0.58,
      metalness: 0.05,
    }),
    foliageForest: new THREE.MeshStandardMaterial({
      color: 0x1e3f40,
      emissive: 0x0f2d2c,
      emissiveIntensity: 0.25,
      roughness: 0.78,
      metalness: 0.03,
    }),
    crystalViolet: new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7e22ce,
      emissiveIntensity: 1.05,
      roughness: 0.18,
      metalness: 0.35,
    }),
    crystalCyan: new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.95,
      roughness: 0.16,
      metalness: 0.38,
    }),
    crystalGold: new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.65,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x854d0e,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.9,
    }),
    river: new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      emissive: 0x0e7490,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      metalness: 0.55,
      transparent: true,
      opacity: 0.88,
    }),
    waterfall: new THREE.MeshBasicMaterial({
      map: waterfallTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    }),
    runeLine: new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.55,
    }),
    barrierEnergy: new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    }),
    shadowBody: new THREE.MeshStandardMaterial({
      color: 0x1d1330,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.45,
      roughness: 0.55,
      metalness: 0.25,
    }),
    shadowEye: new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
    }),
    lanternGlow: new THREE.MeshBasicMaterial({
      color: 0xfde68a,
    }),
    cloud: new THREE.MeshBasicMaterial({
      color: 0x7c6fa3,
      transparent: true,
      opacity: 0.3,
    }),
    textures,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      Object.values(materials).forEach((v) => {
        if (v instanceof THREE.Material) v.dispose();
      });
    },
  };

  return materials;
}

/**
 * Creates a smooth gradient Fantasy Kingdom sky dome with stars & horizon glow.
 */
export function createFantasySkyDome(): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(210, 32, 20);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x090617) },
      uMidColor: { value: new THREE.Color(0x211545) },
      uHorizonColor: { value: new THREE.Color(0x52347c) },
      uMoonDir: { value: new THREE.Vector3(0.32, 0.34, -0.88).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uMoonDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.32, h));
        col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));
        float moonDot = max(dot(dir, uMoonDir), 0.0);
        float moonHalo = pow(moonDot, 16.0) * 0.42;
        float moonDisk = smoothstep(0.9965, 0.9982, moonDot) * 1.15;
        col += vec3(0.84, 0.72, 1.0) * moonHalo + vec3(0.98, 0.95, 1.0) * moonDisk;
        // subtle horizon aurora band
        float aurora = exp(-pow((h - 0.14) * 10.0, 2.0)) * (0.5 + 0.5 * sin(dir.x * 7.0 + dir.z * 4.0));
        col += vec3(0.25, 0.14, 0.45) * aurora * 0.32;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'FantasySkyDome';
  mesh.renderOrder = -10;
  return {
    mesh,
    material,
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}

/**
 * Distant kingdom skyline backdrop anchored relative to camera Z so mountains,
 * floating citadel, waterfalls, and clouds always frame the horizon majestically.
 */
export function createDistantKingdomBackdrop(mats: SharedRunMaterials): {
  group: THREE.Group;
  floatingIslands: THREE.Group[];
  clouds: THREE.Mesh[];
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'DistantKingdomBackdrop';
  const geos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  // Ring of distant mountain peaks
  const peakGeo = trackGeo(new THREE.ConeGeometry(28, 56, 7));
  for (let i = 0; i < 14; i++) {
    const angle = -Math.PI * 0.92 + (i / 13) * Math.PI * 0.84;
    const dist = 128 + (i % 3) * 18;
    const m = new THREE.Mesh(peakGeo, mats.stoneDark);
    const scaleY = 0.72 + (i % 4) * 0.24;
    const scaleXZ = 0.85 + ((i * 7) % 5) * 0.18;
    m.scale.set(scaleXZ, scaleY, scaleXZ);
    m.position.set(Math.cos(angle) * dist, scaleY * 22 - 12, Math.sin(angle) * dist);
    m.rotation.y = i * 1.1;
    group.add(m);
  }

  // Grand Distant Fantasy Castle / Citadel silhouette straight ahead
  const citadel = new THREE.Group();
  citadel.position.set(0, 6, -125);
  const keepGeo = trackGeo(new THREE.BoxGeometry(16, 26, 14));
  const keep = new THREE.Mesh(keepGeo, mats.stoneWall);
  keep.position.y = 13;
  citadel.add(keep);

  const spireGeo = trackGeo(new THREE.CylinderGeometry(2.6, 3.8, 30, 8));
  const spireRoofGeo = trackGeo(new THREE.ConeGeometry(4.2, 13, 8));
  const towerOffsets: Array<[number, number, number]> = [
    [-11, -2, 1.0],
    [11, -2, 1.0],
    [0, 3, 1.38],
    [-18, 4, 0.76],
    [18, 4, 0.76],
  ];
  for (const [tx, tz, sc] of towerOffsets) {
    const t = new THREE.Mesh(spireGeo, mats.stoneWall);
    t.scale.setScalar(sc);
    t.position.set(tx, 14 * sc, tz);
    const r = new THREE.Mesh(spireRoofGeo, mats.foliageGlowViolet);
    r.scale.setScalar(sc);
    r.position.set(tx, 34 * sc, tz);
    const beacon = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.1 * sc, 0)), mats.crystalGold);
    beacon.position.set(tx, 41.5 * sc, tz);
    citadel.add(t, r, beacon);
  }
  group.add(citadel);

  // Floating islands with glowing waterfalls
  const floatingIslands: THREE.Group[] = [];
  const islandRockGeo = trackGeo(new THREE.ConeGeometry(7.5, 11, 7));
  const islandTopGeo = trackGeo(new THREE.CylinderGeometry(7.8, 7.2, 1.8, 7));
  const fallGeo = trackGeo(new THREE.PlaneGeometry(1.6, 24));
  const treeTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.35, 0.6, 3.6, 6));
  const treeCrownGeo = trackGeo(new THREE.IcosahedronGeometry(2.6, 1));

  const islandPositions: Array<[number, number, number, number]> = [
    [-34, 18, -72, 1.15],
    [36, 21, -84, 1.3],
    [-52, 26, -108, 1.0],
    [54, 16, -64, 0.92],
  ];
  islandPositions.forEach(([x, y, z, s], idx) => {
    const isl = new THREE.Group();
    isl.position.set(x, y, z);
    isl.scale.setScalar(s);
    const rock = new THREE.Mesh(islandRockGeo, mats.mossRock);
    rock.rotation.x = Math.PI;
    rock.position.y = -5.4;
    const cap = new THREE.Mesh(islandTopGeo, mats.grass);
    cap.position.y = 0.6;
    const fall = new THREE.Mesh(fallGeo, mats.waterfall);
    fall.position.set(idx % 2 === 0 ? 3.2 : -3.2, -12, 3.2);
    const tr = new THREE.Mesh(treeTrunkGeo, mats.bark);
    tr.position.set(-1.5, 3.1, 0);
    const tc = new THREE.Mesh(
      treeCrownGeo,
      idx % 2 === 0 ? mats.foliageGlowCyan : mats.foliageGlowViolet
    );
    tc.position.set(-1.5, 6.2, 0);
    const cry = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.2, 0)), mats.crystalViolet);
    cry.position.set(2.4, 2.8, -1.2);
    isl.add(rock, cap, fall, tr, tc, cry);
    isl.userData.baseY = y;
    isl.userData.phase = idx * 1.6;
    group.add(isl);
    floatingIslands.push(isl);
  });

  // Soft low-poly clouds
  const clouds: THREE.Mesh[] = [];
  const cloudGeo = trackGeo(new THREE.IcosahedronGeometry(6.5, 1));
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Mesh(cloudGeo, mats.cloud);
    c.scale.set(2.4 + (i % 3) * 0.6, 0.55, 1.1);
    c.position.set(-65 + i * 20, 34 + (i % 3) * 7, -90 - (i % 2) * 28);
    group.add(c);
    clouds.push(c);
  }

  return {
    group,
    floatingIslands,
    clouds,
    dispose: () => geos.forEach((g) => g.dispose()),
  };
}

/**
 * Builds a reusable pooled Fantasy Kingdom track chunk (length = CHUNK_LENGTH).
 */
export function buildTrackChunk(
  mats: SharedRunMaterials,
  variant: 'forest' | 'bridge' | 'citadel',
  seed: number
): THREE.Group {
  const chunk = new THREE.Group();
  chunk.name = `TrackChunk_${variant}`;

  // Main running causeway
  const roadGeo = new THREE.BoxGeometry(TRACK_WIDTH, 0.8, CHUNK_LENGTH);
  const road = new THREE.Mesh(roadGeo, variant === 'bridge' ? mats.cobbleBridge : mats.cobble);
  road.position.y = -0.4;
  road.receiveShadow = true;
  chunk.add(road);

  // Subtle glowing lane divider strips flush on top
  const lineGeo = new THREE.BoxGeometry(0.08, 0.03, CHUNK_LENGTH - 0.2);
  for (const lx of [-LANE_WIDTH * 0.5, LANE_WIDTH * 0.5]) {
    const strip = new THREE.Mesh(lineGeo, mats.runeLine);
    strip.position.set(lx, 0.015, 0);
    chunk.add(strip);
  }

  // Stone curbs with alternating glowing lanterns
  const curbGeo = new THREE.BoxGeometry(0.55, 0.42, CHUNK_LENGTH);
  const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.45, 6);
  const lampGeo = new THREE.OctahedronGeometry(0.24, 0);

  for (const side of [-1, 1]) {
    const edgeX = side * (TRACK_WIDTH * 0.5 + 0.25);
    const curb = new THREE.Mesh(curbGeo, mats.stoneWall);
    curb.position.set(edgeX, 0.14, 0);
    curb.receiveShadow = true;
    chunk.add(curb);

    for (const lz of [-7.5, 5.5]) {
      const post = new THREE.Mesh(postGeo, mats.stoneDark);
      post.position.set(edgeX, 0.9, lz);
      const lamp = new THREE.Mesh(lampGeo, mats.lanternGlow);
      lamp.position.set(edgeX, 1.82, lz);
      chunk.add(post, lamp);
    }
  }

  // Flanking biome scenery
  if (variant === 'bridge') {
    // Glowing river sweeping far underneath both sides
    const riverGeo = new THREE.PlaneGeometry(42, CHUNK_LENGTH);
    const river = new THREE.Mesh(riverGeo, mats.river);
    river.rotation.x = -Math.PI * 0.5;
    river.position.y = -3.4;
    chunk.add(river);

    // Bridge arches / stone columns underneath
    const pillarGeo = new THREE.BoxGeometry(1.1, 4.4, 2.2);
    for (const side of [-1, 1]) {
      const p1 = new THREE.Mesh(pillarGeo, mats.stoneDark);
      p1.position.set(side * (TRACK_WIDTH * 0.5 + 0.15), -2.4, -7);
      const p2 = new THREE.Mesh(pillarGeo, mats.stoneDark);
      p2.position.set(side * (TRACK_WIDTH * 0.5 + 0.15), -2.4, 7);
      chunk.add(p1, p2);

      // Tall arched side crystal
      const archCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), mats.crystalCyan);
      archCrystal.scale.set(0.75, 2.1, 0.75);
      archCrystal.position.set(side * 10.2, 0.8, (seed % 2 === 0 ? -4 : 4));
      chunk.add(archCrystal);
    }
  } else {
    // Rolling grass banks left & right
    const bankGeo = new THREE.BoxGeometry(26, 1.0, CHUNK_LENGTH);
    for (const side of [-1, 1]) {
      const bank = new THREE.Mesh(bankGeo, mats.grass);
      bank.position.set(side * (TRACK_WIDTH * 0.5 + 13.4), -0.58, 0);
      bank.receiveShadow = true;
      chunk.add(bank);
    }

    // Giant glowing trees + crystal clusters + magical ruins
    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.78, 5.2, 7);
    const canopyBigGeo = new THREE.IcosahedronGeometry(2.7, 1);
    const canopySubGeo = new THREE.IcosahedronGeometry(1.65, 0);
    const crystalGeo = new THREE.OctahedronGeometry(0.72, 0);

    for (const side of [-1, 1]) {
      const baseOff = TRACK_WIDTH * 0.5 + 4.4;
      for (let i = 0; i < 2; i++) {
        const z = -6.5 + i * 13 + ((seed + i) % 3) * 0.8;
        const x = side * (baseOff + i * 2.2 + ((seed * 3 + i) % 3) * 1.4);

        if (variant === 'citadel' && i === 1) {
          // Ancient stone castle wall pillar / ruin arch
          const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.85, 8.8, 8), mats.stoneWall);
          tower.position.set(x + side * 1.6, 4.1, z);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 3.6, 8), mats.foliageGlowViolet);
          cap.position.set(x + side * 1.6, 10.1, z);
          chunk.add(tower, cap);
        } else {
          // Giant glowing fantasy tree (3-part composite)
          const tree = new THREE.Group();
          tree.position.set(x, 0, z);
          const trunk = new THREE.Mesh(trunkGeo, mats.bark);
          trunk.position.y = 2.5;
          const mat =
            (seed + i + (side > 0 ? 1 : 0)) % 3 === 0
              ? mats.foliageGlowViolet
              : (seed + i) % 3 === 1
                ? mats.foliageGlowCyan
                : mats.foliageForest;
          const top = new THREE.Mesh(canopyBigGeo, mat);
          top.position.set(0, 6.2, 0);
          const sub = new THREE.Mesh(canopySubGeo, mat);
          sub.position.set(side * -1.1, 4.9, 0.9);
          tree.add(trunk, top, sub);
          const sc = 0.85 + ((seed + i) % 4) * 0.16;
          tree.scale.setScalar(sc);
          chunk.add(tree);
        }
      }

      // Glowing crystal cluster near the curb
      const cGroup = new THREE.Group();
      cGroup.position.set(side * (TRACK_WIDTH * 0.5 + 1.85), 0, (seed % 2 === 0 ? 1 : -1) * 2.2);
      const cMat = side < 0 ? mats.crystalViolet : mats.crystalCyan;
      const c1 = new THREE.Mesh(crystalGeo, cMat);
      c1.scale.set(0.7, 1.8, 0.7);
      c1.position.y = 0.9;
      c1.rotation.z = side * -0.18;
      const c2 = new THREE.Mesh(crystalGeo, cMat);
      c2.scale.set(0.5, 1.15, 0.5);
      c2.position.set(side * 0.55, 0.55, 0.35);
      c2.rotation.z = side * 0.25;
      cGroup.add(c1, c2);
      chunk.add(cGroup);
    }
  }

  return chunk;
}

export interface DefaultHeroHandle {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  cloak: THREE.Mesh;
  bodyGroup: THREE.Group;
  crownGroup: THREE.Group;
  bladeGroup: THREE.Group;
  auraRing: THREE.Mesh;
  shieldBubble: THREE.Mesh;
  applyCosmetics: (
    equipped: Partial<Record<RunCosmeticItem['slot'], string>>,
    catalog: RunCosmeticItem[]
  ) => void;
  dispose: () => void;
}

/**
 * Composite 10+ part VOIDHUB default fantasy hero: *Void Knight*.
 * Grounded cleanly at y = 0 with bottom-center pivot so feet meet the road flush.
 */
export function buildDefaultVoidKnight(): DefaultHeroHandle {
  const root = new THREE.Group();
  root.name = 'DefaultVoidKnight';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const armorDark = tm(
    new THREE.MeshStandardMaterial({ color: 0x1e1830, roughness: 0.42, metalness: 0.72 })
  );
  const armorTrim = tm(
    new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.4,
      roughness: 0.28,
      metalness: 0.8,
    })
  );
  const visorMat = tm(new THREE.MeshBasicMaterial({ color: 0xd8b4fe }));
  const cloakMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x6d28d9,
      emissive: 0x2e1065,
      emissiveIntensity: 0.25,
      roughness: 0.86,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  const bladeMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.7,
    })
  );
  const crownMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.7,
      roughness: 0.22,
      metalness: 0.85,
    })
  );
  const auraMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Legs (pivot anchored at hip y=0.68 so legs swing cleanly)
  const legGeo = tg(new THREE.BoxGeometry(0.24, 0.66, 0.26));
  const leftLeg = new THREE.Mesh(legGeo, armorDark);
  leftLeg.position.set(-0.17, 0.34, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, armorDark);
  rightLeg.position.set(0.17, 0.34, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(leftLeg, rightLeg);

  // Torso cuirass + glowing chest core
  const torso = new THREE.Mesh(tg(new THREE.BoxGeometry(0.58, 0.66, 0.34)), armorDark);
  torso.position.y = 0.98;
  torso.castShadow = true;
  const chestCore = new THREE.Mesh(tg(new THREE.OctahedronGeometry(0.11, 0)), visorMat);
  chestCore.position.set(0, 1.02, -0.18);
  bodyGroup.add(torso, chestCore);

  // Shoulder pauldrons
  const pauldronGeo = tg(new THREE.SphereGeometry(0.19, 10, 8));
  const leftP = new THREE.Mesh(pauldronGeo, armorTrim);
  leftP.position.set(-0.37, 1.24, 0);
  const rightP = new THREE.Mesh(pauldronGeo, armorTrim);
  rightP.position.set(0.37, 1.24, 0);
  bodyGroup.add(leftP, rightP);

  // Arms
  const armGeo = tg(new THREE.BoxGeometry(0.18, 0.54, 0.18));
  const leftArm = new THREE.Mesh(armGeo, armorDark);
  leftArm.position.set(-0.4, 0.92, 0);
  const rightArm = new THREE.Mesh(armGeo, armorDark);
  rightArm.position.set(0.4, 0.92, 0);
  bodyGroup.add(leftArm, rightArm);

  // Helm + luminous visor facing forward (-Z)
  const helm = new THREE.Mesh(tg(new THREE.BoxGeometry(0.42, 0.42, 0.42)), armorDark);
  helm.position.set(0, 1.54, 0);
  helm.castShadow = true;
  const visor = new THREE.Mesh(tg(new THREE.BoxGeometry(0.32, 0.11, 0.08)), visorMat);
  visor.position.set(0, 1.55, -0.2);
  bodyGroup.add(helm, visor);

  // Flowing Cloak hanging down behind (+Z)
  const cloak = new THREE.Mesh(tg(new THREE.PlaneGeometry(0.62, 0.92, 1, 2)), cloakMat);
  cloak.position.set(0, 0.84, 0.24);
  cloak.rotation.x = 0.24;
  bodyGroup.add(cloak);

  // Unlockable Crown / Halo slot
  const crownGroup = new THREE.Group();
  const halo = new THREE.Mesh(tg(new THREE.TorusGeometry(0.28, 0.035, 8, 24)), crownMat);
  halo.rotation.x = Math.PI * 0.5;
  halo.position.y = 1.92;
  const spire = new THREE.Mesh(tg(new THREE.OctahedronGeometry(0.08, 0)), crownMat);
  spire.position.set(0, 2.02, -0.24);
  crownGroup.add(halo, spire);
  crownGroup.visible = false;
  bodyGroup.add(crownGroup);

  // Unlockable Back Blade slot
  const bladeGroup = new THREE.Group();
  const hilt = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6)), armorTrim);
  hilt.position.set(0.18, 1.38, 0.26);
  hilt.rotation.z = 0.65;
  const blade = new THREE.Mesh(tg(new THREE.BoxGeometry(0.12, 1.12, 0.04)), bladeMat);
  blade.position.set(-0.18, 0.96, 0.28);
  blade.rotation.z = 0.65;
  bladeGroup.add(hilt, blade);
  bladeGroup.visible = false;
  bodyGroup.add(bladeGroup);

  // Unlockable Aura Ring slot
  const auraRing = new THREE.Mesh(tg(new THREE.RingGeometry(0.75, 0.92, 28)), auraMat);
  auraRing.rotation.x = -Math.PI * 0.5;
  auraRing.position.y = 0.06;
  auraRing.visible = false;
  root.add(auraRing);

  // Active Power-Up Shield Bubble
  const shieldBubble = new THREE.Mesh(
    tg(new THREE.IcosahedronGeometry(1.18, 1)),
    tm(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
      })
    )
  );
  shieldBubble.position.y = 0.96;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  const applyCosmetics = (
    equipped: Partial<Record<RunCosmeticItem['slot'], string>>,
    catalog: RunCosmeticItem[]
  ) => {
    const findItem = (slot: RunCosmeticItem['slot']) => {
      const id = equipped[slot];
      return id ? catalog.find((c) => c.id === id) : undefined;
    };

    const cloakItem = findItem('cloak');
    cloakMat.color.set(cloakItem?.accentHex || '#6d28d9');
    armorTrim.color.set(cloakItem?.accentHex || '#7c3aed');

    const crownItem = findItem('crown');
    crownGroup.visible = Boolean(crownItem);
    if (crownItem) {
      crownMat.color.set(crownItem.accentHex);
      crownMat.emissive.set(crownItem.accentHex);
    }

    const bladeItem = findItem('blade');
    bladeGroup.visible = Boolean(bladeItem);
    if (bladeItem) {
      bladeMat.color.set(bladeItem.accentHex);
      bladeMat.emissive.set(bladeItem.accentHex);
    }

    const auraItem = findItem('aura');
    auraRing.visible = Boolean(auraItem);
    if (auraItem) {
      auraMat.color.set(auraItem.accentHex);
    }
  };

  return {
    root,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    cloak,
    bodyGroup,
    crownGroup,
    bladeGroup,
    auraRing,
    shieldBubble,
    applyCosmetics,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface ObstacleHitbox {
  /** Half-width (X), full height bounds [minY, maxY], half-depth (Z) */
  halfW: number;
  minY: number;
  maxY: number;
  halfD: number;
}

export function getObstacleHitbox(kind: RunObstacleKind): ObstacleHitbox {
  switch (kind) {
    case 'fallen-tree':
      return { halfW: 0.92, minY: 0, maxY: 0.78, halfD: 0.42 };
    case 'crate':
      return { halfW: 0.65, minY: 0, maxY: 1.02, halfD: 0.56 };
    case 'magic-barrier':
      // Floating arcane gate: slide underneath (clear gap 0..0.88m)!
      return { halfW: 0.98, minY: 0.96, maxY: 2.35, halfD: 0.25 };
    case 'rock':
      return { halfW: 0.74, minY: 0, maxY: 1.48, halfD: 0.62 };
    case 'creature':
      return { halfW: 0.62, minY: 0.05, maxY: 1.55, halfD: 0.52 };
    case 'crystal-hazard':
      return { halfW: 0.62, minY: 0, maxY: 1.72, halfD: 0.52 };
  }
}

export function buildObstacleMesh(
  kind: RunObstacleKind,
  mats: SharedRunMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = `Obs_${kind}`;

  if (kind === 'fallen-tree') {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 2.05, 8), mats.bark);
    log.rotation.z = Math.PI * 0.5;
    log.position.y = 0.36;
    log.castShadow = true;
    const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), mats.foliageGlowCyan);
    moss.position.set(-0.45, 0.68, 0);
    g.add(log, moss);
  } else if (kind === 'crate') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.05, 1.15), mats.woodCrate);
    box.position.y = 0.525;
    box.castShadow = true;
    g.add(box);
  } else if (kind === 'magic-barrier') {
    // High glowing rune beam between two tall stone pillars — slide underneath!
    const pillarGeo = new THREE.BoxGeometry(0.22, 2.45, 0.24);
    const leftP = new THREE.Mesh(pillarGeo, mats.stoneDark);
    leftP.position.set(-0.96, 1.225, 0);
    const rightP = new THREE.Mesh(pillarGeo, mats.stoneDark);
    rightP.position.set(0.96, 1.225, 0);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.05, 0.16), mats.barrierEnergy);
    bar.position.set(0, 1.56, 0);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.2, 0.34), mats.stoneWall);
    topCap.position.set(0, 2.38, 0);
    g.add(leftP, rightP, bar, topCap);
  } else if (kind === 'rock') {
    const main = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), mats.mossRock);
    main.scale.set(1.0, 0.96, 0.88);
    main.position.y = 0.72;
    main.castShadow = true;
    const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mats.mossRock);
    sub.position.set(0.55, 0.32, 0.25);
    g.add(main, sub);
  } else if (kind === 'creature') {
    // Shadow Wisp Golem
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), mats.shadowBody);
    body.position.y = 0.82;
    body.castShadow = true;
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 5), mats.crystalViolet);
    hornL.position.set(-0.36, 1.48, 0);
    hornL.rotation.z = 0.35;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 5), mats.crystalViolet);
    hornR.position.set(0.36, 1.48, 0);
    hornR.rotation.z = -0.35;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), mats.shadowEye);
    eyeL.position.set(-0.18, 0.92, 0.52);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), mats.shadowEye);
    eyeR.position.set(0.18, 0.92, 0.52);
    g.add(body, hornL, hornR, eyeL, eyeR);
  } else {
    // crystal-hazard
    const cMain = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), mats.crystalViolet);
    cMain.scale.set(0.85, 1.8, 0.85);
    cMain.position.y = 0.95;
    const cLeft = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mats.crystalCyan);
    cLeft.scale.set(0.75, 1.5, 0.75);
    cLeft.position.set(-0.42, 0.58, 0.1);
    cLeft.rotation.z = 0.3;
    const cRight = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mats.crystalViolet);
    cRight.scale.set(0.75, 1.4, 0.75);
    cRight.position.set(0.42, 0.52, -0.1);
    cRight.rotation.z = -0.3;
    g.add(cMain, cLeft, cRight);
  }

  return g;
}

export function buildCollectibleMesh(
  kind: RunCollectibleKind,
  mats: SharedRunMaterials
): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'coin') {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.09, 14), mats.gold);
    coin.rotation.x = Math.PI * 0.5;
    g.add(coin);
  } else if (kind === 'gem') {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mats.crystalCyan);
    gem.scale.set(0.85, 1.25, 0.85);
    g.add(gem);
  } else {
    // Rare Astral Relic
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), mats.crystalGold);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 20), mats.crystalViolet);
    ring.rotation.x = Math.PI * 0.35;
    g.add(core, ring);
  }
  return g;
}

export function buildPowerUpMesh(type: RunPowerUpType, mats: SharedRunMaterials): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.06, 8, 22),
    type === 'shield'
      ? mats.crystalCyan
      : type === 'boost'
        ? mats.crystalGold
        : type === 'magnet'
          ? mats.crystalViolet
          : mats.foliageGlowCyan
  );
  const inner = new THREE.Mesh(
    type === 'shield'
      ? new THREE.IcosahedronGeometry(0.42, 0)
      : type === 'boost'
        ? new THREE.ConeGeometry(0.34, 0.72, 6)
        : type === 'magnet'
          ? new THREE.TorusGeometry(0.28, 0.1, 8, 12, Math.PI * 1.2)
          : new THREE.OctahedronGeometry(0.38, 0),
    type === 'shield'
      ? mats.crystalCyan
      : type === 'boost'
        ? mats.crystalGold
        : mats.crystalViolet
  );
  if (type === 'boost') inner.rotation.x = Math.PI * 0.5;
  g.add(ring, inner);
  return g;
}
