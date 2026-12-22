import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { HumanoidConfig, SceneObject } from './types.ts';

/**
 * Generates a subtle stud-grid procedural CanvasTexture reminiscent of Roblox baseplates,
 * keeping textures 100% procedural with zero external network requests.
 */
export function createBaseplateStudTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4dbe5';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = 2;
  const step = size / 4;
  for (let i = 0; i <= 4; i += 1) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const cx = col * step + step * 0.5;
      const cy = row * step + step * 0.5;
      const r = step * 0.24;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.beginPath();
      ctx.arc(cx + 1.5, cy + 1.5, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a soft radial contact shadow texture for grounding objects and avatar.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a right-triangle wedge geometry centered at origin with unit dimensions (1x1x1).
 */
export function createWedgeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

export interface AvatarRig {
  root: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  headGroup: THREE.Group;
}

let cachedR6FaceTexture: THREE.CanvasTexture | null = null;

function getR6FaceTexture(): THREE.CanvasTexture {
  if (cachedR6FaceTexture) return cachedR6FaceTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Classic friendly R6 eyes
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.ellipse(size * 0.34, size * 0.42, 16, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(size * 0.66, size * 0.42, 16, 21, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle eye highlights
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(size * 0.34 - 4, size * 0.42 - 7, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * 0.66 - 4, size * 0.42 - 7, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Classic curved smile
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.52, 46, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  cachedR6FaceTexture = tex;
  return tex;
}

/**
 * Builds a soft radial light-glow CanvasTexture for pre-baked static light decals.
 */
export function createBakedLightTexture(colorHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.62)`);
  grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.24)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an authentic classic Roblox R6 character avatar with softly rounded edges
 * matching classic 2:2:1 torso, flush 1:2:1 arms/legs, and classic rounded-cylinder head.
 * Grounded cleanly at Y=0.
 */
export function createPlayerAvatar(shirtColor = '#2563eb'): AvatarRig {
  const root = new THREE.Group();

  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.45,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#f5d08a',
    roughness: 0.54,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: '#1f4f82',
    roughness: 0.58,
    metalness: 0.04,
  });

  // Scale factor so total avatar height ~2.9m in world space while preserving exact R6 1:2:1 / 2:2:1 ratios
  const S = 0.5;

  // Classic R6 legs: 1x2x1 flush under torso (pivot at hip Y = 2*S = 1.0)
  const legGeo = new RoundedBoxGeometry(0.98 * S, 1.98 * S, 0.98 * S, 3, 0.1 * S);

  const buildLeg = (sideX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 2.0 * S, 0);

    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.y = -1.0 * S;
    leg.castShadow = true;
    leg.receiveShadow = true;

    pivot.add(leg);
    return pivot;
  };

  const leftLegPivot = buildLeg(-0.5 * S);
  const rightLegPivot = buildLeg(0.5 * S);

  // Classic R6 torso: exact 2x2x1 proportion with soft rounded bevel
  const torso = new THREE.Mesh(
    new RoundedBoxGeometry(1.98 * S, 1.98 * S, 1.0 * S, 3, 0.1 * S),
    shirtMat
  );
  torso.position.y = 3.0 * S;
  torso.castShadow = true;
  torso.receiveShadow = true;

  // Classic R6 arms: exact 1x2x1 flush beside torso (shoulder pivot at Y = 3.9*S)
  const armGeo = new RoundedBoxGeometry(0.98 * S, 1.98 * S, 0.98 * S, 3, 0.1 * S);

  const buildArm = (sideX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sideX, 3.85 * S, 0);

    const arm = new THREE.Mesh(armGeo, skinMat);
    arm.position.y = -0.85 * S;
    arm.castShadow = true;
    arm.receiveShadow = true;

    // Slight classic shoulder cap matching shirt color
    const sleeve = new THREE.Mesh(
      new RoundedBoxGeometry(1.0 * S, 0.42 * S, 1.0 * S, 2, 0.08 * S),
      shirtMat
    );
    sleeve.position.y = -0.08 * S;
    sleeve.castShadow = true;

    pivot.add(arm, sleeve);
    return pivot;
  };

  const leftArmPivot = buildArm(-1.5 * S);
  const rightArmPivot = buildArm(1.5 * S);

  // Classic R6 rounded-bevel cylinder head (iconic Roblox silhouette) + crisp smiling face facing -Z
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 4.66 * S, 0);

  const headShape = new THREE.CylinderGeometry(0.58 * S, 0.58 * S, 1.18 * S, 24);
  const head = new THREE.Mesh(headShape, skinMat);
  head.castShadow = true;
  head.receiveShadow = true;

  const headCapTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.58 * S, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    skinMat
  );
  headCapTop.scale.set(1, 0.3, 1);
  headCapTop.position.y = 0.57 * S;

  const headCapBottom = new THREE.Mesh(
    new THREE.SphereGeometry(0.58 * S, 20, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    skinMat
  );
  headCapBottom.scale.set(1, 0.25, 1);
  headCapBottom.position.y = -0.57 * S;

  const facePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95 * S, 0.95 * S),
    new THREE.MeshBasicMaterial({
      map: getR6FaceTexture(),
      transparent: true,
      depthWrite: false,
    })
  );
  facePlane.position.set(0, -0.02 * S, -0.59 * S);
  facePlane.rotation.y = Math.PI; // Face toward -Z forward direction

  headGroup.add(head, headCapTop, headCapBottom, facePlane);

  root.add(leftLegPivot, rightLegPivot, torso, leftArmPivot, rightArmPivot, headGroup);

  return {
    root,
    leftArm: leftArmPivot,
    rightArm: rightArmPivot,
    leftLeg: leftLegPivot,
    rightLeg: rightLegPivot,
    headGroup,
  };
}

/**
 * Builds a hierarchical 3D Bone Rig for any SceneObject that has a Humanoid node attached.
 * Returns the root group and a map of boneId -> pivot Object3D for live keyframe animation playback.
 */
export function buildHumanoidBoneRig(
  humanoid: HumanoidConfig,
  objectId: string
): { group: THREE.Group; bones: Map<string, THREE.Object3D> } {
  const root = new THREE.Group();
  root.userData.isHumanoidRig = true;
  const boneMap = new Map<string, THREE.Object3D>();
  const S = 0.5;

  // First pass: create pivot groups & meshes
  for (const def of humanoid.bones) {
    const pivot = new THREE.Group();
    pivot.name = def.id;
    pivot.position.set(def.offset[0] * S, def.offset[1] * S, def.offset[2] * S);
    pivot.userData = { boneId: def.id, basePos: pivot.position.clone() };

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.color || '#2563eb'),
      roughness: 0.48,
      metalness: 0.05,
    });
    const isHead = def.name.toLowerCase().includes('head');
    const geo = isHead
      ? new THREE.CylinderGeometry(def.size[0] * 0.5 * S, def.size[0] * 0.5 * S, def.size[1] * S, 18)
      : new RoundedBoxGeometry(def.size[0] * S, def.size[1] * S, def.size[2] * S, 2, 0.08 * S);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId, boneId: def.id };
    pivot.add(mesh);

    if (isHead) {
      const facePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(def.size[0] * 0.8 * S, def.size[1] * 0.8 * S),
        new THREE.MeshBasicMaterial({
          map: getR6FaceTexture(),
          transparent: true,
          depthWrite: false,
        })
      );
      facePlane.position.set(0, 0, -def.size[2] * 0.52 * S);
      facePlane.rotation.y = Math.PI;
      pivot.add(facePlane);
    }

    boneMap.set(def.id, pivot);
  }

  // Second pass: link parent-child hierarchy (offset relative to parent)
  for (const def of humanoid.bones) {
    const node = boneMap.get(def.id);
    if (!node) continue;
    const parent = def.parentBoneId ? boneMap.get(def.parentBoneId) : undefined;
    if (parent && parent !== node) {
      parent.add(node);
    } else {
      root.add(node);
    }
  }

  // Lift rig so feet rest nicely above base Y=0
  root.position.y = 1.5;
  return { group: root, bones: boneMap };
}

/**
 * Builds composite multi-part Object3D for each SceneObject type (zero single-box hero props).
 */
export function buildSceneObjectGroup(
  obj: SceneObject,
  sharedGeos: {
    box: THREE.BufferGeometry;
    sphere: THREE.BufferGeometry;
    cylinder: THREE.BufferGeometry;
    wedge: THREE.BufferGeometry;
  },
  studTexture: THREE.CanvasTexture | null,
  options?: { bakeStaticLights?: boolean }
): THREE.Group {
  const group = new THREE.Group();
  group.name = obj.id;
  group.userData = { objectId: obj.id };

  const wantsShadow = obj.castShadow !== false;

  // If a Humanoid node is attached, render its hierarchical Bone Rig directly on this parent object
  if (obj.humanoid?.enabled) {
    const rig = buildHumanoidBoneRig(obj.humanoid, obj.id);
    group.add(rig.group);
    group.userData.boneMap = rig.bones;
    group.userData.humanoid = obj.humanoid;
    group.position.set(obj.position[0], obj.position[1], obj.position[2]);
    group.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
    group.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
    group.visible = obj.visible;
    return group;
  }

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(obj.material.color),
    roughness: obj.material.roughness,
    metalness: obj.material.metalness,
    transparent: obj.material.opacity < 0.99,
    opacity: obj.material.opacity,
    emissive: obj.material.emissive ? new THREE.Color(obj.material.emissive) : new THREE.Color('#000000'),
    emissiveIntensity: obj.material.emissiveIntensity ?? 0,
  });

  if (obj.type === 'block') {
    const mesh = new THREE.Mesh(sharedGeos.box, mat);
    if (studTexture && obj.scale[0] >= 3 && obj.scale[2] >= 3) {
      const topMap = studTexture.clone();
      topMap.needsUpdate = true;
      topMap.repeat.set(Math.max(1, Math.round(obj.scale[0] / 3.5)), Math.max(1, Math.round(obj.scale[2] / 3.5)));
      mat.map = topMap;
      mat.polygonOffset = false;
    }
    mesh.castShadow = wantsShadow && obj.scale[1] > 0.25 && !(obj.id === 'baseplate_main');
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (obj.type === 'sphere') {
    const mesh = new THREE.Mesh(sharedGeos.sphere, mat);
    mesh.castShadow = wantsShadow;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (obj.type === 'cylinder') {
    const mesh = new THREE.Mesh(sharedGeos.cylinder, mat);
    mesh.castShadow = wantsShadow;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (obj.type === 'wedge') {
    const mesh = new THREE.Mesh(sharedGeos.wedge, mat);
    mesh.castShadow = wantsShadow;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    mesh.userData = { objectId: obj.id };
    group.add(mesh);
  } else if (obj.type === 'spawn') {
    const rimMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.45,
      metalness: 0.6,
    });
    const base = new THREE.Mesh(new RoundedBoxGeometry(1, 0.55, 1, 2, 0.08), rimMat);
    base.position.y = 0.275;
    base.receiveShadow = true;
    base.castShadow = wantsShadow;

    const plate = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.35, 0.84, 2, 0.06), mat);
    plate.position.y = 0.62;
    plate.receiveShadow = true;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.035, 8, 24),
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.2,
        metalness: 0.85,
        emissive: '#3b82f6',
        emissiveIntensity: 0.4,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.83;

    const marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.22, 4),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.5 })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(0, 0.86, -0.22);

    [base, plate, ring, marker].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(base, plate, ring, marker);
  } else if (obj.type === 'trigger') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.4,
      metalness: 0.7,
    });
    const frame = new THREE.Mesh(new RoundedBoxGeometry(1, 0.65, 1, 2, 0.08), frameMat);
    frame.receiveShadow = true;
    const inner = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.82, 0.78, 2, 0.06), mat);
    inner.position.y = 0.14;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.1, 0.14),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.2, metalness: 0.4, emissive: '#38bdf8', emissiveIntensity: 0.6 })
    );
    bar.position.y = 0.58;
    [frame, inner, bar].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(frame, inner, bar);
  } else if (obj.type === 'collectible') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mat);
    core.position.y = 0.15;
    core.castShadow = wantsShadow;

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.05, 8, 24),
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        roughness: 0.18,
        metalness: 0.9,
      })
    );
    halo.rotation.x = Math.PI / 2.6;
    halo.position.y = 0.15;

    [core, halo].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(core, halo);
    group.userData.spinTarget = true;
  } else if (obj.type === 'prop_tree') {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#6b4f3a',
      roughness: 0.92,
      metalness: 0.0,
    });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.2, 8), trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = wantsShadow;
    trunk.receiveShadow = true;

    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.3, 10), mat);
    tier1.position.y = 2.65;
    tier1.castShadow = wantsShadow;
    tier1.receiveShadow = true;

    const matMid = mat.clone();
    matMid.color = mat.color.clone().offsetHSL(0, 0.03, 0.06);
    const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.1, 10), matMid);
    tier2.position.y = 4.1;
    tier2.castShadow = wantsShadow;

    const matTop = mat.clone();
    matTop.color = mat.color.clone().offsetHSL(0, 0.04, 0.12);
    const tier3 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.8, 10), matTop);
    tier3.position.y = 5.35;
    tier3.castShadow = wantsShadow;

    [trunk, tier1, tier2, tier3].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(trunk, tier1, tier2, tier3);
  } else if (obj.type === 'light') {
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.45, 0.5, 12),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.8 })
    );
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 12, 12),
      new THREE.MeshStandardMaterial({
        color: obj.material.color,
        emissive: obj.material.color,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      })
    );
    bulb.position.y = -0.3;

    const useBaked = (options?.bakeStaticLights !== false) && obj.anchored;
    if (useBaked) {
      // Zero per-frame PointLight shader cost! Uses pre-baked radial light glow & floor pool.
      group.userData.bakedLight = true;
      const haloTex = createBakedLightTexture(obj.material.color);
      const glowSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0.65,
        })
      );
      glowSprite.scale.set(3.2, 3.2, 1);
      glowSprite.position.y = -0.3;
      group.add(glowSprite);
    } else {
      const pt = new THREE.PointLight(obj.material.color, 18, 22, 1.7);
      pt.position.y = -0.45;
      group.add(pt);
    }

    [housing, bulb].forEach((m) => {
      m.layers.enable(1);
      m.userData = { objectId: obj.id };
    });
    group.add(housing, bulb);
  }

  group.position.set(obj.position[0], obj.position[1], obj.position[2]);
  group.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  group.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
  group.visible = obj.visible;

  return group;
}

export function disposeObjectGroup(group: THREE.Object3D) {
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (!mesh.geometry.userData.shared) {
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && !std.map.userData.shared) {
          std.map.dispose();
        }
        m.dispose();
      });
    }
  });
}
