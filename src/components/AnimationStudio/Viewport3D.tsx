import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  KeyRound,
  Move,
  RotateCw,
  Scale,
  Sun,
} from 'lucide-react';
import {
  CharacterProfile,
  SceneObject3D,
  Transform3DKeyframe,
} from '../../types/studio';
import { interpolate3DTransform } from '../../utils/storage';

interface Viewport3DProps {
  objects: SceneObject3D[];
  keyframes: Transform3DKeyframe[];
  currentFrame: number;
  characters: CharacterProfile[];
  hybrid2DEnabled: boolean;
  lightingPreset: 'studio' | 'golden' | 'moonlight';
  theme?: 'light' | 'dark';
  onChangeLighting: (preset: 'studio' | 'golden' | 'moonlight') => void;
  onToggleHybrid: () => void;
  onSelectObject?: (id: string | null) => void;
  onRecordKeyframe: (
    objectId: string,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number]
  ) => void;
  onUpdateObjectTransform: (
    objectId: string,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number]
  ) => void;
}

// Pre-allocated scratch vectors/colors to prevent per-frame GC
const _mouse = new THREE.Vector2();

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
  g.addColorStop(0, 'rgba(0,0,0,0.45)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHybrid2DCardTexture(character: CharacterProfile): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 480;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 320, 480);

  const p = character.palette;
  // Soft paper card outline to read as a crisp 2D cutout inside 3D space
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(14, 14, 292, 452, 16);
  ctx.fill();
  ctx.stroke();

  // Stylized 2D figure matching character identity
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  // Legs
  ctx.fillStyle = p.secondaryOutfit;
  ctx.beginPath();
  ctx.roundRect(118, 285, 34, 145, 14);
  ctx.roundRect(168, 285, 34, 145, 14);
  ctx.fill();
  ctx.stroke();
  // Torso
  ctx.fillStyle = p.primaryOutfit;
  ctx.beginPath();
  ctx.roundRect(102, 160, 116, 138, 22);
  ctx.fill();
  ctx.stroke();
  // Head
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(160, 108, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Hair cap
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(160, 96, 48, Math.PI, Math.PI * 2);
  ctx.fill();
  // Eyes
  ctx.fillStyle = p.line;
  ctx.beginPath();
  ctx.arc(144, 110, 5, 0, Math.PI * 2);
  ctx.arc(176, 110, 5, 0, Math.PI * 2);
  ctx.fill();
  // Smile
  ctx.beginPath();
  ctx.arc(160, 122, 12, 0.2, Math.PI - 0.2);
  ctx.stroke();

  // Label at bottom of sprite plane
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 18px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`2D: ${character.name}`, 160, 452);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Composite 3–12 part procedural 3D cartoon character grounded at Y=0
function buildCartoonCharacterGroup(character: CharacterProfile): THREE.Group {
  const g = new THREE.Group();
  const p = character.palette;
  const skinMat = new THREE.MeshStandardMaterial({ color: p.skin, roughness: 0.62, metalness: 0.0 });
  const suitMat = new THREE.MeshStandardMaterial({ color: p.primaryOutfit, roughness: 0.42, metalness: 0.08 });
  const pantMat = new THREE.MeshStandardMaterial({ color: p.secondaryOutfit, roughness: 0.78, metalness: 0.0 });
  const accentMat = new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.28, metalness: 0.45 });
  const hairMat = new THREE.MeshStandardMaterial({ color: p.hair, roughness: 0.72, metalness: 0.05 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.12, metalness: 0.1 });

  // Boots (bottom-center flush on Y=0)
  for (const sx of [-0.22, 0.22]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.36), accentMat);
    boot.position.set(sx, 0.09, 0.05);
    boot.castShadow = true;
    boot.receiveShadow = true;
    g.add(boot);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.72, 16), pantMat);
    leg.position.set(sx, 0.54, 0);
    leg.castShadow = true;
    g.add(leg);
  }

  // Pelvis
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.36), pantMat);
  pelvis.position.set(0, 0.98, 0);
  pelvis.castShadow = true;
  g.add(pelvis);

  // Torso Jacket
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.35, 0.86, 18), suitMat);
  torso.position.set(0, 1.52, 0);
  torso.castShadow = true;
  g.add(torso);

  // Collar / Trim Accent
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 10, 20), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.94, 0);
  g.add(collar);

  // Arms & Hands
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.52, 6, 12), suitMat);
    arm.position.set(sx * 0.54, 1.54, 0);
    arm.rotation.z = sx * 0.22;
    arm.castShadow = true;
    g.add(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), skinMat);
    hand.position.set(sx * 0.64, 1.15, 0.05);
    hand.castShadow = true;
    g.add(hand);
  }

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 20), skinMat);
  head.position.set(0, 2.34, 0);
  head.castShadow = true;
  g.add(head);

  // Hair cap
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.41, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
  hair.position.set(0, 2.38, -0.04);
  hair.rotation.x = -0.18;
  hair.castShadow = true;
  g.add(hair);

  // Eyes
  for (const sx of [-0.14, 0.14]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), eyeMat);
    eye.position.set(sx, 2.36, 0.34);
    g.add(eye);
  }

  return g;
}

function buildPropGroup(obj: SceneObject3D, characters: CharacterProfile[]): THREE.Group {
  const g = new THREE.Group();
  if (obj.kind === 'character-3d') {
    const ch = characters.find((c) => c.id === obj.characterId) || characters[0];
    return buildCartoonCharacterGroup(ch);
  }
  if (obj.kind === 'prop-arch') {
    const stone = new THREE.MeshStandardMaterial({ color: obj.color, roughness: 0.78, metalness: 0.08 });
    const trim = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.32, metalness: 0.65 });
    for (const sx of [-1.7, 1.7]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.2, 0.55), stone);
      col.position.set(sx, 1.6, 0);
      col.castShadow = true;
      col.receiveShadow = true;
      g.add(col);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.25, 0.75), trim);
      base.position.set(sx, 0.125, 0);
      g.add(base);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 0.68), stone);
    beam.position.set(0, 3.45, 0);
    beam.castShadow = true;
    g.add(beam);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.36, 0.12, 0.76), trim);
    bar.position.set(0, 3.76, 0);
    g.add(bar);
    return g;
  }
  if (obj.kind === 'prop-crate') {
    const wood = new THREE.MeshStandardMaterial({ color: obj.color, roughness: 0.82, metalness: 0.0 });
    const metal = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.3, metalness: 0.8 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), wood);
    body.position.set(0, 0.425, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.1, 0.99), metal);
    band.position.set(0, 0.425, 0);
    g.add(band);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 1.0), metal);
    topCap.position.set(0, 0.84, 0);
    g.add(topCap);
    return g;
  }
  if (obj.kind === 'prop-lamp') {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.75 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: obj.color,
      emissive: obj.color,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.12, 16), poleMat);
    base.position.set(0, 0.06, 0);
    g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 2.4, 12), poleMat);
    pole.position.set(0, 1.25, 0);
    pole.castShadow = true;
    g.add(pole);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.42, 16), poleMat);
    head.position.set(-0.1, 2.5, 0.08);
    head.rotation.z = 0.35;
    g.add(head);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), bulbMat);
    bulb.position.set(-0.16, 2.36, 0.12);
    g.add(bulb);
    return g;
  }
  if (obj.kind === 'prop-tree') {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6B4423', roughness: 0.9, metalness: 0.0 });
    const leafMat = new THREE.MeshStandardMaterial({ color: obj.color, roughness: 0.75, metalness: 0.0 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.0, 10), trunkMat);
    trunk.position.set(0, 0.5, 0);
    trunk.castShadow = true;
    g.add(trunk);
    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 8), leafMat);
    tier1.position.set(0, 1.45, 0);
    tier1.castShadow = true;
    g.add(tier1);
    const tier2 = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.2, 8), leafMat);
    tier2.position.set(0, 2.25, 0);
    tier2.castShadow = true;
    g.add(tier2);
    const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.9, 8), leafMat);
    tier3.position.set(0, 2.9, 0);
    tier3.castShadow = true;
    g.add(tier3);
    return g;
  }
  // Hybrid 2D + 3D Character Plane Card
  const ch = characters.find((c) => c.id === obj.characterId) || characters[0];
  const tex = createHybrid2DCardTexture(ch);
  const planeMat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.05,
    side: THREE.DoubleSide,
    roughness: 0.85,
  });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), planeMat);
  card.position.set(0, 1.125, 0);
  g.add(card);
  return g;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  objects,
  keyframes,
  currentFrame,
  characters,
  hybrid2DEnabled,
  lightingPreset,
  theme = 'light',
  onChangeLighting,
  onToggleHybrid,
  onSelectObject,
  onRecordKeyframe,
  onUpdateObjectTransform,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(objects[0]?.id || null);
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [dockExpanded, setDockExpanded] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    transformControls: TransformControls;
    meshMap: Map<string, THREE.Group>;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    groundMat: THREE.MeshStandardMaterial;
    requestRender: () => void;
  } | null>(null);

  const callbacksRef = useRef({ onSelectObject, onUpdateObjectTransform });
  callbacksRef.current = { onSelectObject, onUpdateObjectTransform };

  // Mount Three.js scene ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL strictly for rendering cost
    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 460);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#DCE1E9');
    scene.fog = new THREE.Fog('#DCE1E9', 10, 26);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 800) / (container.clientHeight || 460),
      0.1,
      100
    );
    camera.position.set(4.2, 3.2, 6.4);

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#DCEBFF', '#7E8899', 1.0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF5E6', 2.2);
    keyLight.position.set(5, 8, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#60A5FA', 1.05);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);

    // Ground plane + subtle studio grid + radial contact shadow
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#CFD5DF',
      roughness: 0.92,
      metalness: 0.03,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(16, 16, 0x3b82f6, 0x94a3b8);
    grid.position.y = 0.02;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);

    const shadowTex = createContactShadowTexture();
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.55 })
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.015;
    scene.add(contactPlane);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.35, -0.4);
    controls.enableDamping = !isSoftwareGl;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 2;
    controls.maxDistance = 18;
    controls.update();

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.75);
    scene.add(transformControls.getHelper());

    const meshMap = new Map<string, THREE.Group>();

    // On-demand render scheduler with software WebGL afterDraw pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('change', requestRender);
    transformControls.addEventListener('change', requestRender);
    transformControls.addEventListener('dragging-changed', (ev) => {
      controls.enabled = !ev.value;
      if (!ev.value && transformControls.object) {
        const obj = transformControls.object;
        const oid = obj.userData.objectId as string | undefined;
        if (oid) {
          callbacksRef.current.onUpdateObjectTransform(
            oid,
            [Number(obj.position.x.toFixed(2)), Number(obj.position.y.toFixed(2)), Number(obj.position.z.toFixed(2))],
            [Number(obj.rotation.x.toFixed(2)), Number(obj.rotation.y.toFixed(2)), Number(obj.rotation.z.toFixed(2))],
            [Number(obj.scale.x.toFixed(2)), Number(obj.scale.y.toFixed(2)), Number(obj.scale.z.toFixed(2))]
          );
        }
      }
    });

    // Raycast click to select objects
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouse, camera);
      const targets = Array.from(meshMap.values());
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        let cur: THREE.Object3D | null = hits[0].object;
        while (cur && !cur.userData.objectId) cur = cur.parent;
        if (cur?.userData.objectId) {
          const oid = String(cur.userData.objectId);
          setSelectedId(oid);
          callbacksRef.current.onSelectObject?.(oid);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    sceneRef.current = {
      scene,
      camera,
      renderer,
      controls,
      transformControls,
      meshMap,
      keyLight,
      hemiLight,
      rimLight,
      groundMat,
      requestRender,
    };

    requestRender();

    return () => {
      disposed = true;
      ro.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      transformControls.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
          else m.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync Scene Objects & Animated Keyframe Transforms
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    const existingIds = new Set(objects.map((o) => o.id));
    for (const [id, group] of ctx.meshMap.entries()) {
      if (!existingIds.has(id)) {
        if (ctx.transformControls.object === group) ctx.transformControls.detach();
        ctx.scene.remove(group);
        ctx.meshMap.delete(id);
      }
    }

    for (const obj of objects) {
      let group = ctx.meshMap.get(obj.id);
      if (!group) {
        group = buildPropGroup(obj, characters);
        group.userData.objectId = obj.id;
        ctx.scene.add(group);
        ctx.meshMap.set(obj.id, group);
      }
      group.visible = obj.kind === 'hybrid-2d-card' ? obj.visible && hybrid2DEnabled : obj.visible;
      const anim = interpolate3DTransform(keyframes, obj.id, currentFrame);
      const pos = anim ? anim.position : obj.position;
      const rot = anim ? anim.rotation : obj.rotation;
      const sc = anim ? anim.scale : obj.scale;
      group.position.set(pos[0], pos[1], pos[2]);
      group.rotation.set(rot[0], rot[1], rot[2]);
      group.scale.set(sc[0], sc[1], sc[2]);
    }

    const activeGroup = selectedId ? ctx.meshMap.get(selectedId) : null;
    if (activeGroup && activeGroup.visible) {
      ctx.transformControls.attach(activeGroup);
      ctx.transformControls.setMode(transformMode);
    } else {
      ctx.transformControls.detach();
    }

    ctx.requestRender();
  }, [characters, currentFrame, hybrid2DEnabled, keyframes, objects, selectedId, transformMode]);

  // Sync Lighting Preset & Theme
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const isLight = theme === 'light';
    if (lightingPreset === 'golden') {
      const bg = isLight ? '#E7DCD0' : '#2A221C';
      ctx.scene.background = new THREE.Color(bg);
      ctx.scene.fog = new THREE.Fog(bg, 10, 26);
      ctx.groundMat.color.set(isLight ? '#D7C8B8' : '#2E251F');
      ctx.keyLight.color.set('#FFD29D');
      ctx.keyLight.intensity = 2.6;
      ctx.hemiLight.color.set('#FFE4C4');
      ctx.rimLight.color.set('#F59E0B');
    } else if (lightingPreset === 'moonlight') {
      ctx.scene.background = new THREE.Color('#131926');
      ctx.scene.fog = new THREE.Fog('#131926', 9, 24);
      ctx.groundMat.color.set('#182030');
      ctx.keyLight.color.set('#A5C4FF');
      ctx.keyLight.intensity = 1.9;
      ctx.hemiLight.color.set('#64748B');
      ctx.rimLight.color.set('#38BDF8');
    } else {
      const bg = isLight ? '#E1E5EC' : '#181C24';
      ctx.scene.background = new THREE.Color(bg);
      ctx.scene.fog = new THREE.Fog(bg, 10, 26);
      ctx.groundMat.color.set(isLight ? '#D1D7E0' : '#1E232E');
      ctx.keyLight.color.set('#FFF5E6');
      ctx.keyLight.intensity = isLight ? 2.1 : 2.4;
      ctx.hemiLight.color.set(isLight ? '#DCEBFF' : '#BBD4FF');
      ctx.rimLight.color.set('#60A5FA');
    }
    ctx.requestRender();
  }, [lightingPreset, theme]);

  const handleKeyframeClick = () => {
    if (!selectedId || !sceneRef.current) return;
    const g = sceneRef.current.meshMap.get(selectedId);
    if (!g) return;
    onRecordKeyframe(
      selectedId,
      [Number(g.position.x.toFixed(2)), Number(g.position.y.toFixed(2)), Number(g.position.z.toFixed(2))],
      [Number(g.rotation.x.toFixed(2)), Number(g.rotation.y.toFixed(2)), Number(g.rotation.z.toFixed(2))],
      [Number(g.scale.x.toFixed(2)), Number(g.scale.y.toFixed(2)), Number(g.scale.z.toFixed(2))]
    );
  };

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center rounded-lg border cs-border cs-panel p-6 text-center">
        <div className="space-y-2 max-w-sm">
          <div className="font-display font-semibold text-sm">3D Viewport Unavailable</div>
          <p className="text-xs cs-text-muted">
            WebGL could not initialize on this device. Switch to the 2D Canvas or Character Rig modes to keep animating.
          </p>
        </div>
      </div>
    );
  }

  const selectedObj = objects.find((o) => o.id === selectedId);

  const isLight = theme === 'light';
  const dockBg = isLight
    ? 'bg-[#F5F6F8]/95 border-[#CFD5DF] text-[#181C24] shadow-sm'
    : 'bg-[#181C24]/94 border-white/15 text-white';

  return (
    <div className={`relative w-full h-full rounded-lg overflow-hidden border cs-border ${isLight ? 'bg-[#E1E5EC]' : 'bg-[#181C24]'}`}>
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Viewport Label */}
      <div className={`absolute top-3 left-3 px-2.5 py-1 rounded-md border text-[11px] pointer-events-none flex items-center gap-2 ${dockBg}`}>
        <span className="font-medium">3D Stage</span>
        <span className="opacity-40">·</span>
        <span className="opacity-75">{selectedObj ? selectedObj.name : 'Click any object'}</span>
      </div>

      {/* Collapsible Bottom Control Dock (Zero backdrop-filter over WebGL) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center z-10 max-w-[94%]">
        <button
          onClick={() => setDockExpanded((e) => !e)}
          className={`px-3 py-0.5 rounded-t-md border border-b-0 text-[11px] flex items-center gap-1 cursor-pointer cs-control ${dockBg}`}
        >
          {dockExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          <span>{dockExpanded ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockExpanded && (
          <div className={`px-3 py-2 rounded-lg border flex items-center gap-2.5 flex-wrap justify-center ${dockBg}`}>
            {/* Transform Gizmo Mode */}
            <div className={`flex items-center gap-0.5 p-0.5 rounded-md ${isLight ? 'bg-[#E6E9EF]' : 'bg-white/8'}`}>
              {[
                { id: 'translate' as const, icon: <Move className="w-3.5 h-3.5" />, label: 'Move' },
                { id: 'rotate' as const, icon: <RotateCw className="w-3.5 h-3.5" />, label: 'Rotate' },
                { id: 'scale' as const, icon: <Scale className="w-3.5 h-3.5" />, label: 'Scale' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setTransformMode(m.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer cs-control ${
                    transformMode === m.id
                      ? 'cs-accent-bg text-white'
                      : isLight
                      ? 'text-[#4B5362] hover:text-[#181C24]'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            <div className={`w-px h-5 ${isLight ? 'bg-[#D2D7E0]' : 'bg-white/15'}`} />

            {/* Object Selector */}
            <select
              value={selectedId || ''}
              onChange={(e) => setSelectedId(e.target.value || null)}
              className={`h-7 px-2 rounded border text-[11px] outline-none ${
                isLight
                  ? 'bg-white border-[#D2D7E0] text-[#181C24]'
                  : 'bg-white/10 border-white/15 text-white'
              }`}
            >
              {objects.map((o) => (
                <option key={o.id} value={o.id} className={isLight ? 'bg-white text-[#181C24]' : 'bg-[#181C24] text-white'}>
                  {o.name}
                </option>
              ))}
            </select>

            {/* Keyframe Transform */}
            <button
              onClick={handleKeyframeClick}
              disabled={!selectedId}
              className="h-7 px-2.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-medium flex items-center gap-1 disabled:opacity-40 cursor-pointer cs-control"
            >
              <KeyRound className="w-3 h-3" />
              <span>Key 3D</span>
            </button>

            <div className={`w-px h-5 ${isLight ? 'bg-[#D2D7E0]' : 'bg-white/15'}`} />

            {/* Lighting Preset */}
            <div className="flex items-center gap-1 text-[11px]">
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              {(['studio', 'golden', 'moonlight'] as const).map((lp) => (
                <button
                  key={lp}
                  onClick={() => onChangeLighting(lp)}
                  className={`px-2 py-1 rounded capitalize cursor-pointer cs-control ${
                    lightingPreset === lp
                      ? isLight
                        ? 'bg-[#E2E6ED] text-[#181C24] font-medium'
                        : 'bg-white/20 text-white font-medium'
                      : isLight
                      ? 'text-[#5F6776] hover:text-[#181C24]'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {lp}
                </button>
              ))}
            </div>

            <div className={`w-px h-5 ${isLight ? 'bg-[#D2D7E0]' : 'bg-white/15'}`} />

            {/* Hybrid 2D + 3D Layer Toggle */}
            <button
              onClick={onToggleHybrid}
              className={`h-7 px-2.5 rounded text-[11px] font-medium border cursor-pointer cs-control ${
                hybrid2DEnabled
                  ? 'cs-accent-soft cs-accent-text border-[var(--cs-accent)]'
                  : isLight
                  ? 'border-[#D2D7E0] text-[#5F6776] hover:text-[#181C24]'
                  : 'border-white/15 text-white/60 hover:text-white'
              }`}
            >
              Hybrid 2D: {hybrid2DEnabled ? 'On' : 'Off'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

// =====================================
// Offscreen 3D renderer for video/PNG export.
// Reuses the exact same prop/character builders and lighting presets as the
// live viewport, minus editor-only helpers (grid, gizmo, orbit controls).
// The export camera matches the viewport's default framing; orbit position
// is not stored in the document, so it cannot be reproduced in export.
// =====================================
export interface ExportRenderer3D {
  canvas: HTMLCanvasElement;
  renderFrame: (frame: number) => void;
  dispose: () => void;
}

export function create3DExportRenderer(opts: {
  objects: SceneObject3D[];
  keyframes: Transform3DKeyframe[];
  characters: CharacterProfile[];
  hybrid2DEnabled: boolean;
  lightingPreset: 'studio' | 'golden' | 'moonlight';
  theme?: 'light' | 'dark';
  width: number;
  height: number;
}): ExportRenderer3D {
  // Software WebGL (SwiftShader/llvmpipe) renders this scene orders of
  // magnitude slower; match the live viewport and drop AA/shadows, and
  // render at half resolution (compositor upscales) so export cannot stall.
  const isSoftwareGl = (() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  })();
  const renderScale = isSoftwareGl ? 0.5 : 1;
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(Math.round(opts.width * renderScale), Math.round(opts.height * renderScale), false);

  const scene = new THREE.Scene();
  const isLight = (opts.theme ?? 'light') === 'light';
  const bg =
    opts.lightingPreset === 'golden'
      ? isLight ? '#E7DCD0' : '#2A221C'
      : opts.lightingPreset === 'moonlight'
        ? '#131926'
        : isLight ? '#E1E5EC' : '#181C24';
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, 10, 26);

  if (!isSoftwareGl) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(42, opts.width / opts.height, 0.1, 100);
  camera.position.set(4.2, 3.2, 6.4);
  camera.lookAt(0, 1.35, -0.4);

  const hemi = new THREE.HemisphereLight(
    opts.lightingPreset === 'golden' ? '#FFE4C4' : opts.lightingPreset === 'moonlight' ? '#64748B' : isLight ? '#DCEBFF' : '#BBD4FF',
    '#7E8899',
    1.0,
  );
  scene.add(hemi);
  const key = new THREE.DirectionalLight(
    opts.lightingPreset === 'golden' ? '#FFD29D' : opts.lightingPreset === 'moonlight' ? '#A5C4FF' : '#FFF5E6',
    opts.lightingPreset === 'golden' ? 2.6 : opts.lightingPreset === 'moonlight' ? 1.9 : isLight ? 2.1 : 2.4,
  );
  key.position.set(5, 8, 5);
  key.castShadow = !isSoftwareGl;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight(
    opts.lightingPreset === 'golden' ? '#F59E0B' : opts.lightingPreset === 'moonlight' ? '#38BDF8' : '#60A5FA',
    1.05,
  );
  rim.position.set(-4, 4, -5);
  scene.add(rim);

  const groundMat = new THREE.MeshStandardMaterial({
    color:
      opts.lightingPreset === 'golden'
        ? isLight ? '#D7C8B8' : '#2E251F'
        : opts.lightingPreset === 'moonlight'
          ? '#182030'
          : isLight ? '#D1D7E0' : '#1E232E',
    roughness: 0.92,
    metalness: 0.03,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const shadowTex = createContactShadowTexture();
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.55 }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.015;
  scene.add(contact);

  const groups = new Map<string, THREE.Group>();
  for (const obj of opts.objects) {
    const group = buildPropGroup(obj, opts.characters);
    group.visible = obj.kind === 'hybrid-2d-card' ? obj.visible && opts.hybrid2DEnabled : obj.visible;
    scene.add(group);
    groups.set(obj.id, group);
  }

  // Present frames through a 2D canvas: drawing a WebGL canvas directly into
  // a captured (MediaRecorder) canvas can stall the GPU pipeline and drop
  // every video frame on software-GL systems. readPixels + putImageData is
  // slower per frame but reliable everywhere.
  const presentCanvas = document.createElement('canvas');
  presentCanvas.width = renderer.domElement.width;
  presentCanvas.height = renderer.domElement.height;
  const presentCtx = presentCanvas.getContext('2d')!;
  const pixels = new Uint8Array(presentCanvas.width * presentCanvas.height * 4);
  const imageData = presentCtx.createImageData(presentCanvas.width, presentCanvas.height);

  return {
    canvas: presentCanvas,
    renderFrame(frame: number) {
      for (const obj of opts.objects) {
        const group = groups.get(obj.id);
        if (!group) continue;
        const anim = interpolate3DTransform(opts.keyframes, obj.id, frame);
        const pos = anim ? anim.position : obj.position;
        const rot = anim ? anim.rotation : obj.rotation;
        const sc = anim ? anim.scale : obj.scale;
        group.position.set(pos[0], pos[1], pos[2]);
        group.rotation.set(rot[0], rot[1], rot[2]);
        group.scale.set(sc[0], sc[1], sc[2]);
      }
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const w = presentCanvas.width;
      const h = presentCanvas.height;
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      // WebGL rows are bottom-up; flip into ImageData order.
      const rowBytes = w * 4;
      for (let y = 0; y < h; y++) {
        imageData.data.set(pixels.subarray((h - 1 - y) * rowBytes, (h - y) * rowBytes), y * rowBytes);
      }
      presentCtx.putImageData(imageData, 0, 0);
    },
    dispose() {
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
          else m.dispose();
        }
      });
      shadowTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
