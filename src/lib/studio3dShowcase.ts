import * as THREE from 'three';
import type { BuiltinStudioModelId } from '../types/voidhub';

export interface ProceduralShowcaseResult {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
}

function makeMat(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(params);
}

function createSpinClip(
  targetName: string,
  clipName: string,
  duration = 4
): THREE.AnimationClip {
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
  const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 2, 0));
  const track = new THREE.QuaternionKeyframeTrack(
    `${targetName}.quaternion`,
    [0, duration / 2, duration],
    [q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w, q2.x, q2.y, q2.z, q2.w]
  );
  return new THREE.AnimationClip(clipName, duration, [track]);
}

function createSwingTrack(
  nodeName: string,
  axis: 'x' | 'y' | 'z',
  amplitude: number,
  duration = 2
): THREE.QuaternionKeyframeTrack {
  const e0 = new THREE.Euler(0, 0, 0);
  const e1 = new THREE.Euler(
    axis === 'x' ? amplitude : 0,
    axis === 'y' ? amplitude : 0,
    axis === 'z' ? amplitude : 0
  );
  const e2 = new THREE.Euler(
    axis === 'x' ? -amplitude : 0,
    axis === 'y' ? -amplitude : 0,
    axis === 'z' ? -amplitude : 0
  );
  const q0 = new THREE.Quaternion().setFromEuler(e0);
  const q1 = new THREE.Quaternion().setFromEuler(e1);
  const q2 = new THREE.Quaternion().setFromEuler(e2);

  return new THREE.QuaternionKeyframeTrack(
    `${nodeName}.quaternion`,
    [0, duration * 0.25, duration * 0.5, duration * 0.75, duration],
    [
      q0.x, q0.y, q0.z, q0.w,
      q1.x, q1.y, q1.z, q1.w,
      q0.x, q0.y, q0.z, q0.w,
      q2.x, q2.y, q2.z, q2.w,
      q0.x, q0.y, q0.z, q0.w,
    ]
  );
}

function buildVoidR15Rig(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'VoidR15Guardian';

  const armorMat = makeMat({ color: 0x181326, metalness: 0.55, roughness: 0.36 });
  const trimMat = makeMat({ color: 0x2e2249, metalness: 0.78, roughness: 0.22 });
  const skinMat = makeMat({ color: 0x0f0c18, metalness: 0.2, roughness: 0.65 });
  const glowMat = makeMat({
    color: 0xa855f7,
    emissive: 0x8b5cf6,
    emissiveIntensity: 1.6,
    roughness: 0.15,
    metalness: 0.1,
  });

  // Lower legs & feet (pivoted at hip)
  const leftLegPivot = new THREE.Group();
  leftLegPivot.name = 'LeftLeg';
  leftLegPivot.position.set(-0.28, 1.0, 0);
  const leftLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.96, 0.48), armorMat);
  leftLegMesh.position.y = -0.5;
  const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.56), trimMat);
  leftBoot.position.set(0, -0.89, 0.03);
  leftLegPivot.add(leftLegMesh, leftBoot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.name = 'RightLeg';
  rightLegPivot.position.set(0.28, 1.0, 0);
  const rightLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.96, 0.48), armorMat);
  rightLegMesh.position.y = -0.5;
  const rightBoot = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.56), trimMat);
  rightBoot.position.set(0, -0.89, 0.03);
  rightLegPivot.add(rightLegMesh, rightBoot);

  // Upper Body / Torso
  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'Torso';
  torsoPivot.position.set(0, 1.0, 0);

  const torsoBox = new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.08, 0.56), armorMat);
  torsoBox.position.y = 0.54;
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62, 0.64), trimMat);
  chestPlate.position.set(0, 0.66, 0.02);
  const coreReactor = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
  coreReactor.position.set(0, 0.68, 0.34);

  // Arms
  const leftArmPivot = new THREE.Group();
  leftArmPivot.name = 'LeftArm';
  leftArmPivot.position.set(-0.78, 0.98, 0);
  const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 0.46), skinMat);
  leftArmMesh.position.y = -0.44;
  const leftPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.54), trimMat);
  leftPauldron.position.y = -0.02;
  const leftCuff = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.5), glowMat);
  leftCuff.position.y = -0.78;
  leftArmPivot.add(leftArmMesh, leftPauldron, leftCuff);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.name = 'RightArm';
  rightArmPivot.position.set(0.78, 0.98, 0);
  const rightArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 0.46), skinMat);
  rightArmMesh.position.y = -0.44;
  const rightPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.54), trimMat);
  rightPauldron.position.y = -0.02;
  const rightCuff = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.5), glowMat);
  rightCuff.position.y = -0.78;
  rightArmPivot.add(rightArmMesh, rightPauldron, rightCuff);

  // Head + Visor
  const headPivot = new THREE.Group();
  headPivot.name = 'Head';
  headPivot.position.set(0, 1.12, 0);
  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.62, 0.64), skinMat);
  headBox.position.y = 0.31;
  const helmCrest = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 0.7), trimMat);
  helmCrest.position.set(0, 0.56, 0);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.08), glowMat);
  visor.position.set(0, 0.34, 0.32);
  headPivot.add(headBox, helmCrest, visor);

  torsoPivot.add(torsoBox, chestPlate, coreReactor, leftArmPivot, rightArmPivot, headPivot);
  root.add(leftLegPivot, rightLegPivot, torsoPivot);

  // Animations
  const walkClip = new THREE.AnimationClip('Walk Cycle', 1.6, [
    createSwingTrack('LeftLeg', 'x', 0.48, 1.6),
    createSwingTrack('RightLeg', 'x', -0.48, 1.6),
    createSwingTrack('LeftArm', 'x', -0.42, 1.6),
    createSwingTrack('RightArm', 'x', 0.42, 1.6),
    new THREE.VectorKeyframeTrack(
      'Torso.position',
      [0, 0.4, 0.8, 1.2, 1.6],
      [0, 1.0, 0, 0, 1.05, 0, 0, 1.0, 0, 0, 1.05, 0, 0, 1.0, 0]
    ),
  ]);

  const idleClip = new THREE.AnimationClip('Hero Idle', 2.8, [
    new THREE.VectorKeyframeTrack(
      'Torso.position',
      [0, 1.4, 2.8],
      [0, 1.0, 0, 0, 1.05, 0, 0, 1.0, 0]
    ),
    createSwingTrack('Head', 'y', 0.22, 2.8),
    createSwingTrack('LeftArm', 'z', 0.05, 2.8),
    createSwingTrack('RightArm', 'z', -0.05, 2.8),
  ]);

  const spinClip = createSpinClip('VoidR15Guardian', 'Showcase Turn', 4.5);

  return { root, animations: [idleClip, walkClip, spinClip] };
}

function buildCyberValkyrieHelm(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'CyberValkyrie';

  const body = new THREE.Group();
  body.name = 'HelmBody';
  body.position.y = 0.85;

  const obsidianMat = makeMat({ color: 0x130e20, metalness: 0.72, roughness: 0.24 });
  const violetMetal = makeMat({ color: 0x6d28d9, metalness: 0.88, roughness: 0.16 });
  const crystalMat = makeMat({
    color: 0xc084fc,
    emissive: 0x7c3aed,
    emissiveIntensity: 1.4,
    roughness: 0.1,
    metalness: 0.25,
  });

  // Helmet dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62),
    obsidianMat
  );
  const faceGuardL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.42), obsidianMat);
  faceGuardL.position.set(-0.54, -0.22, 0.14);
  faceGuardL.rotation.z = 0.14;
  const faceGuardR = faceGuardL.clone();
  faceGuardR.position.x = 0.54;
  faceGuardR.rotation.z = -0.14;

  // Brow tiara rim
  const brow = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.055, 10, 32, Math.PI * 1.25), violetMetal);
  brow.rotation.x = Math.PI / 2;
  brow.rotation.z = -Math.PI * 0.125;
  brow.position.y = 0.04;

  // Center amethyst jewel
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), crystalMat);
  gem.position.set(0, 0.26, 0.58);
  gem.scale.set(0.85, 1.35, 0.6);

  // Swept wing blades via ExtrudeGeometry
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(0.85, 0.55);
  wingShape.lineTo(1.25, 1.12);
  wingShape.lineTo(0.58, 0.72);
  wingShape.lineTo(0.22, 0.34);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });

  const leftWing = new THREE.Mesh(wingGeo, violetMetal);
  leftWing.name = 'LeftWing';
  leftWing.position.set(-0.52, 0.1, -0.05);
  leftWing.rotation.y = Math.PI - 0.35;

  const rightWing = new THREE.Mesh(wingGeo, violetMetal);
  rightWing.name = 'RightWing';
  rightWing.position.set(0.52, 0.1, -0.05);
  rightWing.rotation.y = 0.35;

  // Pedestal base ring
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 0.12, 24), obsidianMat);
  stand.position.y = 0.06;

  body.add(dome, faceGuardL, faceGuardR, brow, gem, leftWing, rightWing);
  root.add(stand, body);

  const hoverClip = new THREE.AnimationClip('Valkyrie Float', 3.0, [
    new THREE.VectorKeyframeTrack(
      'HelmBody.position',
      [0, 1.5, 3.0],
      [0, 0.85, 0, 0, 1.02, 0, 0, 0.85, 0]
    ),
    createSpinClip('HelmBody', 'Helm Float Spin', 3.0).tracks[0],
  ]);

  return { root, animations: [hoverClip] };
}

function buildObsidianGtCoupe(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'ObsidianGTHypercar';

  const bodyPaint = makeMat({ color: 0x181229, metalness: 0.82, roughness: 0.18 });
  const carbonMat = makeMat({ color: 0x0b0a10, metalness: 0.25, roughness: 0.68 });
  const glassMat = makeMat({
    color: 0x2e1f4d,
    metalness: 0.4,
    roughness: 0.08,
    transparent: true,
    opacity: 0.84,
  });
  const alloyMat = makeMat({ color: 0xa78bfa, metalness: 0.92, roughness: 0.15 });
  const tireMat = makeMat({ color: 0x09090d, metalness: 0.05, roughness: 0.85 });
  const headlightMat = makeMat({
    color: 0xe9d5ff,
    emissive: 0xa855f7,
    emissiveIntensity: 2.0,
    roughness: 0.1,
  });

  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'Chassis';

  // Side silhouette extruded across width
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-2.15, 0.24);
  sideProfile.lineTo(2.15, 0.24);
  sideProfile.lineTo(2.22, 0.46);
  sideProfile.lineTo(1.75, 0.66);
  sideProfile.lineTo(0.85, 0.72);
  sideProfile.lineTo(0.25, 1.06);
  sideProfile.lineTo(-0.95, 1.06);
  sideProfile.lineTo(-1.88, 0.74);
  sideProfile.lineTo(-2.2, 0.56);
  sideProfile.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: 1.68,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  hullGeo.translate(0, 0, -0.84);
  const hullMesh = new THREE.Mesh(hullGeo, bodyPaint);

  // Canopy cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.34, 1.38), glassMat);
  cabin.position.set(-0.28, 0.91, 0);

  // Front carbon splitter & rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 1.88), carbonMat);
  splitter.position.set(2.08, 0.2, 0);

  const wingDeck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 1.94), carbonMat);
  wingDeck.position.set(-2.06, 1.08, 0);
  const wingPylonL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.07), alloyMat);
  wingPylonL.position.set(-2.0, 0.9, -0.52);
  const wingPylonR = wingPylonL.clone();
  wingPylonR.position.z = 0.52;

  // Headlight & tail light strips
  const headL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.42), headlightMat);
  headL.position.set(2.2, 0.48, -0.56);
  const headR = headL.clone();
  headR.position.z = 0.56;
  const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.56), headlightMat);
  tailStrip.position.set(-2.22, 0.64, 0);

  chassisGroup.add(hullMesh, cabin, splitter, wingDeck, wingPylonL, wingPylonR, headL, headR, tailStrip);

  // Wheels
  const wheelCoords: Array<[string, number, number]> = [
    ['WheelFL', 1.38, -0.88],
    ['WheelFR', 1.38, 0.88],
    ['WheelRL', -1.36, -0.88],
    ['WheelRR', -1.36, 0.88],
  ];

  const spinTracks: THREE.KeyframeTrack[] = [];
  wheelCoords.forEach(([wName, wx, wz]) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = wName;
    wheelGroup.position.set(wx, 0.36, wz);

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 24), tireMat);
    tire.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.25, 16), alloyMat);
    rim.rotation.x = Math.PI / 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.27), bodyPaint);

    wheelGroup.add(tire, rim, spoke);
    root.add(wheelGroup);

    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI));
    const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI * 2));
    spinTracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${wName}.quaternion`,
        [0, 0.6, 1.2],
        [q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w, q2.x, q2.y, q2.z, q2.w]
      )
    );
  });

  root.add(chassisGroup);

  const driveClip = new THREE.AnimationClip('Wheel Drive', 1.2, [
    ...spinTracks,
    new THREE.VectorKeyframeTrack(
      'Chassis.position',
      [0, 0.6, 1.2],
      [0, 0, 0, 0, 0.025, 0, 0, 0, 0]
    ),
  ]);
  const turntableClip = createSpinClip('ObsidianGTHypercar', 'Showroom Turntable', 6);

  return { root, animations: [driveClip, turntableClip] };
}

function buildSentinelMech(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'SentinelMech';

  const steelMat = makeMat({ color: 0x201b30, metalness: 0.78, roughness: 0.28 });
  const darkJointMat = makeMat({ color: 0x0c0a12, metalness: 0.4, roughness: 0.72 });
  const sensorMat = makeMat({
    color: 0xc084fc,
    emissive: 0x9333ea,
    emissiveIntensity: 1.8,
    roughness: 0.1,
  });

  // Grounded Pelvis & Dual Strut Legs
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.65), darkJointMat);
  pelvis.position.y = 1.15;

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.05, 0.42), steelMat);
  legL.position.set(-0.42, 0.58, 0);
  const footL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.72), darkJointMat);
  footL.position.set(-0.42, 0.08, 0.1);

  const legR = legL.clone();
  legR.position.x = 0.42;
  const footR = footL.clone();
  footR.position.x = 0.42;

  // Articulated Upper Hull
  const upperHull = new THREE.Group();
  upperHull.name = 'MechUpper';
  upperHull.position.set(0, 1.32, 0);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 0.92, 8), steelMat);
  chest.position.y = 0.46;
  const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.16), sensorMat);
  visorBar.position.set(0, 0.62, 0.58);

  const podL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.72), darkJointMat);
  podL.position.set(-0.82, 0.85, -0.05);
  const podR = podL.clone();
  podR.position.x = 0.82;

  const armL = new THREE.Group();
  armL.name = 'MechArmL';
  armL.position.set(-0.92, 0.52, 0);
  const armLMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.85, 10), steelMat);
  armLMesh.position.y = -0.38;
  armL.add(armLMesh);

  const armR = new THREE.Group();
  armR.name = 'MechArmR';
  armR.position.set(0.92, 0.52, 0);
  const armRMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.85, 10), steelMat);
  armRMesh.position.y = -0.38;
  armR.add(armRMesh);

  upperHull.add(chest, visorBar, podL, podR, armL, armR);
  root.add(pelvis, legL, footL, legR, footR, upperHull);

  const scanClip = new THREE.AnimationClip('Recon Scan', 3.4, [
    createSwingTrack('MechUpper', 'y', 0.45, 3.4),
    createSwingTrack('MechArmL', 'x', 0.25, 3.4),
    createSwingTrack('MechArmR', 'x', -0.25, 3.4),
  ]);

  return { root, animations: [scanClip] };
}

function buildVoidbreakerBlade(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'VoidbreakerBlade';

  const weaponGroup = new THREE.Group();
  weaponGroup.name = 'SwordBody';
  weaponGroup.position.y = 0.2;

  const metalMat = makeMat({ color: 0x26203a, metalness: 0.9, roughness: 0.18 });
  const gripMat = makeMat({ color: 0x0e0c16, metalness: 0.15, roughness: 0.78 });
  const plasmaMat = makeMat({
    color: 0xc084fc,
    emissive: 0x8b5cf6,
    emissiveIntensity: 1.5,
    roughness: 0.12,
    metalness: 0.3,
  });

  // Pommel & Hilt
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), metalMat);
  pommel.position.y = 0.18;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.68, 12), gripMat);
  grip.position.y = 0.6;

  // Guard wings
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.24), metalMat);
  guard.position.y = 0.98;
  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), plasmaMat);
  coreGem.position.set(0, 0.98, 0.11);

  // Beveled Blade via ExtrudeGeometry
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.18, 0);
  bladeShape.lineTo(0.18, 0);
  bladeShape.lineTo(0.14, 1.85);
  bladeShape.lineTo(0, 2.28);
  bladeShape.lineTo(-0.14, 1.85);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0, -0.03);
  const bladeMesh = new THREE.Mesh(bladeGeo, metalMat);
  bladeMesh.position.y = 1.06;

  // Glowing center plasma spine
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.78, 0.14), plasmaMat);
  spine.position.y = 2.0;

  weaponGroup.add(pommel, grip, guard, coreGem, bladeMesh, spine);
  root.add(weaponGroup);

  const surgeClip = new THREE.AnimationClip('Energy Surge', 4.0, [
    createSpinClip('SwordBody', 'Sword Inspect', 4.0).tracks[0],
    new THREE.VectorKeyframeTrack(
      'SwordBody.position',
      [0, 2.0, 4.0],
      [0, 0.2, 0, 0, 0.36, 0, 0, 0.2, 0]
    ),
  ]);

  return { root, animations: [surgeClip] };
}

function buildAmethystShrine(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'AmethystShrine';

  const stoneMat = makeMat({ color: 0x161224, metalness: 0.15, roughness: 0.82 });
  const lacquerMat = makeMat({ color: 0x3b1d6e, metalness: 0.55, roughness: 0.3 });
  const crystalMat = makeMat({
    color: 0xd8b4fe,
    emissive: 0x8b5cf6,
    emissiveIntensity: 1.4,
    roughness: 0.1,
    metalness: 0.2,
  });

  // Stepped Dais
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 3.4), stoneMat);
  step1.position.y = 0.11;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.2, 2.5), stoneMat);
  step2.position.y = 0.32;

  // Torii Frame
  const pillarL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.25, 14), lacquerMat);
  pillarL.position.set(-1.1, 1.32, -0.75);
  const pillarR = pillarL.clone();
  pillarR.position.x = 1.1;

  const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, 0.28), lacquerMat);
  lintelTop.position.set(0, 2.42, -0.75);
  const lintelMid = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.12, 0.2), stoneMat);
  lintelMid.position.set(0, 2.05, -0.75);

  // Floating Crystal Monolith
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
  crystal.name = 'FloatingCrystal';
  crystal.position.set(0, 1.35, 0.25);
  crystal.scale.set(0.75, 1.45, 0.75);

  root.add(step1, step2, pillarL, pillarR, lintelTop, lintelMid, crystal);

  const levitateClip = new THREE.AnimationClip('Crystal Levitation', 3.6, [
    new THREE.VectorKeyframeTrack(
      'FloatingCrystal.position',
      [0, 1.8, 3.6],
      [0, 1.35, 0.25, 0, 1.62, 0.25, 0, 1.35, 0.25]
    ),
    createSpinClip('FloatingCrystal', 'Crystal Spin', 3.6).tracks[0],
  ]);

  return { root, animations: [levitateClip] };
}

function buildGyroRelic(): ProceduralShowcaseResult {
  const root = new THREE.Group();
  root.name = 'GyroVoidRelic';

  const goldVioletMat = makeMat({ color: 0xa78bfa, metalness: 0.92, roughness: 0.16 });
  const darkMetalMat = makeMat({ color: 0x1e1833, metalness: 0.84, roughness: 0.26 });
  const coreMat = makeMat({
    color: 0xe9d5ff,
    emissive: 0x9333ea,
    emissiveIntensity: 1.7,
    roughness: 0.08,
    metalness: 0.1,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.2, 28), darkMetalMat);
  base.position.y = 0.1;

  const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.5, 16), darkMetalMat);
  pylon.position.y = 0.42;

  const centerPivot = new THREE.Group();
  centerPivot.position.y = 1.65;

  const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 16, 48), goldVioletMat);
  ringOuter.name = 'RingOuter';
  const ringMid = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.055, 16, 42), darkMetalMat);
  ringMid.name = 'RingMid';
  const ringInner = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.045, 16, 36), goldVioletMat);
  ringInner.name = 'RingInner';
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), coreMat);
  core.name = 'GyroCore';

  centerPivot.add(ringOuter, ringMid, ringInner, core);
  root.add(base, pylon, centerPivot);

  const q0 = new THREE.Quaternion();
  const qX1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
  const qX2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 2, 0, 0));
  const qZ1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI));
  const qZ2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI * 2));

  const gimbalClip = new THREE.AnimationClip('Gimbal Orbit', 4.0, [
    createSpinClip('RingOuter', 'OuterY', 4.0).tracks[0],
    new THREE.QuaternionKeyframeTrack(
      'RingMid.quaternion',
      [0, 2.0, 4.0],
      [q0.x, q0.y, q0.z, q0.w, qX1.x, qX1.y, qX1.z, qX1.w, qX2.x, qX2.y, qX2.z, qX2.w]
    ),
    new THREE.QuaternionKeyframeTrack(
      'RingInner.quaternion',
      [0, 2.0, 4.0],
      [q0.x, q0.y, q0.z, q0.w, qZ1.x, qZ1.y, qZ1.z, qZ1.w, qZ2.x, qZ2.y, qZ2.z, qZ2.w]
    ),
  ]);

  return { root, animations: [gimbalClip] };
}

export function buildBuiltinStudioModel(presetId: BuiltinStudioModelId): ProceduralShowcaseResult {
  let result: ProceduralShowcaseResult;
  switch (presetId) {
    case 'void-r15-rig':
      result = buildVoidR15Rig();
      break;
    case 'cyber-valkyrie-helm':
      result = buildCyberValkyrieHelm();
      break;
    case 'obsidian-gt-coupe':
      result = buildObsidianGtCoupe();
      break;
    case 'sentinel-mech':
      result = buildSentinelMech();
      break;
    case 'voidbreaker-blade':
      result = buildVoidbreakerBlade();
      break;
    case 'amethyst-shrine':
      result = buildAmethystShrine();
      break;
    case 'gyro-relic':
    default:
      result = buildGyroRelic();
      break;
  }

  result.root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  return result;
}
