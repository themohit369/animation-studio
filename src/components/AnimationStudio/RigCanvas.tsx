import React, { useEffect, useRef, useState } from 'react';
import {
  CharacterProfile,
  DrawStroke,
  ExpressionId,
  Frame2D,
  RigJoints,
  StageLayer,
  Vec2,
  VisemeId,
} from '../../types/studio';
import { solveTwoBoneIK, uid } from '../../utils/storage';

interface RigCanvasProps {
  mode: '2d' | 'rig';
  width?: number;
  height?: number;
  character: CharacterProfile;
  rigMode: 'puppet' | 'stickman';
  ikEnabled: boolean;
  physicsSway: boolean;
  joints: RigJoints;
  expression: ExpressionId;
  viseme: VisemeId;
  currentFrame: number;
  onionSkin: boolean;
  onionBefore: number;
  onionAfter: number;
  frames2D: Frame2D[];
  cameraTransform: { x: number; y: number; zoom: number };
  brushTool: 'brush' | 'ink' | 'eraser';
  brushColor: string;
  brushSize: number;
  showRigHandles: boolean;
  show2DLayer: boolean;
  showRigLayer: boolean;
  stageLayers?: StageLayer[];
  theme?: 'light' | 'dark';
  backgroundColor?: string;
  canvasRefOut?: React.RefObject<HTMLCanvasElement | null>;
  onUpdateJoints: (next: RigJoints) => void;
  onAddStroke: (stroke: DrawStroke) => void;
}

const JOINT_ORDER: Array<keyof RigJoints> = [
  'pelvis',
  'torso',
  'neck',
  'head',
  'lShoulder',
  'lElbow',
  'lHand',
  'rShoulder',
  'rElbow',
  'rHand',
  'lHip',
  'lKnee',
  'lFoot',
  'rHip',
  'rKnee',
  'rFoot',
];

function drawLineSeg(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  color: string,
  width: number
) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawStrokesToLayer(
  layerCanvas: HTMLCanvasElement,
  strokes: DrawStroke[],
  width: number,
  height: number,
  tintColor?: string,
  alphaScale = 1
) {
  if (layerCanvas.width !== width) layerCanvas.width = width;
  if (layerCanvas.height !== height) layerCanvas.height = height;
  const ctx = layerCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  for (const s of strokes) {
    if (s.points.length === 0) continue;
    ctx.save();
    ctx.globalAlpha = s.tool === 'eraser' ? 1 : s.opacity * alphaScale;
    ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const strokeCol = s.tool === 'eraser' ? 'rgba(0,0,0,1)' : tintColor || s.color;
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = strokeCol;
    ctx.lineWidth = s.width;

    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, Math.max(0.5, s.width / 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length - 1; i++) {
      const mx = (s.points[i].x + s.points[i + 1].x) / 2;
      const my = (s.points[i].y + s.points[i + 1].y) / 2;
      ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, mx, my);
    }
    const last = s.points[s.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  }
}

export function renderCharacterToCtx(
  ctx: CanvasRenderingContext2D,
  j: RigJoints,
  character: CharacterProfile,
  rigMode: 'puppet' | 'stickman',
  expression: ExpressionId,
  viseme: VisemeId,
  swayOffset = 0,
  alpha = 1,
  theme: 'light' | 'dark' = 'light'
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const p = character.palette;
  const headCenter = { x: j.head.x + swayOffset * 0.4, y: j.head.y };

  // Soft contact shadow on stage floor
  ctx.fillStyle = theme === 'light' ? 'rgba(15,23,42,0.14)' : 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse((j.lFoot.x + j.rFoot.x) / 2, 394, 48, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  if (rigMode === 'stickman') {
    const strokeCol = theme === 'light' ? '#1E2430' : '#F1F5F9';
    // Limbs & spine
    drawLineSeg(ctx, j.pelvis, j.torso, strokeCol, 7);
    drawLineSeg(ctx, j.torso, j.neck, strokeCol, 7);
    drawLineSeg(ctx, j.neck, headCenter, strokeCol, 6);
    drawLineSeg(ctx, j.neck, j.lShoulder, strokeCol, 6);
    drawLineSeg(ctx, j.lShoulder, j.lElbow, strokeCol, 6);
    drawLineSeg(ctx, j.lElbow, j.lHand, strokeCol, 5);
    drawLineSeg(ctx, j.neck, j.rShoulder, strokeCol, 6);
    drawLineSeg(ctx, j.rShoulder, j.rElbow, strokeCol, 6);
    drawLineSeg(ctx, j.rElbow, j.rHand, strokeCol, 5);
    drawLineSeg(ctx, j.pelvis, j.lHip, strokeCol, 6);
    drawLineSeg(ctx, j.lHip, j.lKnee, strokeCol, 6);
    drawLineSeg(ctx, j.lKnee, j.lFoot, strokeCol, 6);
    drawLineSeg(ctx, j.pelvis, j.rHip, strokeCol, 6);
    drawLineSeg(ctx, j.rHip, j.rKnee, strokeCol, 6);
    drawLineSeg(ctx, j.rKnee, j.rFoot, strokeCol, 6);

    // Accent scarf/headband for silhouette direction
    drawLineSeg(ctx, { x: j.neck.x - 10, y: j.neck.y + 4 }, { x: j.neck.x + 18 + swayOffset * 2, y: j.neck.y + 18 }, p.accent, 5);

    // Head circle
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(headCenter.x, headCenter.y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Minimal expressive eyes on stickman
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(headCenter.x - 7, headCenter.y - 2, 2.5, 0, Math.PI * 2);
    ctx.arc(headCenter.x + 7, headCenter.y - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Puppet Character Rendering (Layered silhouette matched to Character Profile palette)
  // Back arm
  drawLineSeg(ctx, j.lShoulder, j.lElbow, p.line, 18);
  drawLineSeg(ctx, j.lShoulder, j.lElbow, p.primaryOutfit, 13);
  drawLineSeg(ctx, j.lElbow, j.lHand, p.line, 16);
  drawLineSeg(ctx, j.lElbow, j.lHand, p.primaryOutfit, 11);
  ctx.fillStyle = p.skin;
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(j.lHand.x, j.lHand.y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Legs (pants + boots)
  drawLineSeg(ctx, j.lHip, j.lKnee, p.line, 22);
  drawLineSeg(ctx, j.lHip, j.lKnee, p.secondaryOutfit, 16);
  drawLineSeg(ctx, j.lKnee, j.lFoot, p.line, 19);
  drawLineSeg(ctx, j.lKnee, j.lFoot, p.secondaryOutfit, 13);

  drawLineSeg(ctx, j.rHip, j.rKnee, p.line, 22);
  drawLineSeg(ctx, j.rHip, j.rKnee, p.secondaryOutfit, 16);
  drawLineSeg(ctx, j.rKnee, j.rFoot, p.line, 19);
  drawLineSeg(ctx, j.rKnee, j.rFoot, p.secondaryOutfit, 13);

  // Boots
  for (const foot of [j.lFoot, j.rFoot]) {
    ctx.fillStyle = p.accent;
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(foot.x - 10, foot.y - 6, 26, 12, 5);
    ctx.fill();
    ctx.stroke();
  }

  // Torso jacket polygon
  ctx.fillStyle = p.primaryOutfit;
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(j.lShoulder.x - 4, j.lShoulder.y - 4);
  ctx.lineTo(j.rShoulder.x + 4, j.rShoulder.y - 4);
  ctx.lineTo(j.rHip.x + 12, j.rHip.y + 8);
  ctx.lineTo(j.lHip.x - 12, j.lHip.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Accent collar / zipper stripe
  drawLineSeg(ctx, { x: j.neck.x, y: j.neck.y + 6 }, { x: j.pelvis.x, y: j.pelvis.y + 4 }, p.accent, 3);

  // Neck
  drawLineSeg(ctx, j.neck, { x: headCenter.x, y: headCenter.y + 18 }, p.skin, 13);

  // Head back hair silhouette
  ctx.fillStyle = p.hair;
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(headCenter.x, headCenter.y + 2, 31, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Face oval
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.ellipse(headCenter.x, headCenter.y + 2, 24, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Front hair bangs
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(headCenter.x, headCenter.y - 6, 26, Math.PI, Math.PI * 2);
  ctx.lineTo(headCenter.x + 24, headCenter.y - 2);
  ctx.quadraticCurveTo(headCenter.x + 10, headCenter.y - 16, headCenter.x - 2, headCenter.y - 4);
  ctx.quadraticCurveTo(headCenter.x - 14, headCenter.y - 18, headCenter.x - 26, headCenter.y - 2);
  ctx.closePath();
  ctx.fill();

  // Eyes & Pupils
  const eyeY = headCenter.y + 1;
  const eyeH = expression === 'happy' ? 3 : expression === 'surprised' ? 6.5 : 5;
  ctx.fillStyle = p.line;
  for (const dx of [-9, 9]) {
    ctx.beginPath();
    ctx.ellipse(headCenter.x + dx, eyeY, 3.6, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
    if (eyeH > 3.5) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(headCenter.x + dx - 1, eyeY - 1.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.line;
    }
  }

  // Eyebrows driven by Expression
  const browTilt =
    expression === 'angry' ? 4 : expression === 'sad' ? -4 : expression === 'determined' ? 2.5 : 0;
  const browLift = expression === 'surprised' ? -4 : expression === 'happy' ? -2 : 0;
  drawLineSeg(
    ctx,
    { x: headCenter.x - 14, y: eyeY - 9 + browLift - browTilt * 0.5 },
    { x: headCenter.x - 4, y: eyeY - 9 + browLift + browTilt * 0.5 },
    p.hair,
    2.6
  );
  drawLineSeg(
    ctx,
    { x: headCenter.x + 4, y: eyeY - 9 + browLift + browTilt * 0.5 },
    { x: headCenter.x + 14, y: eyeY - 9 + browLift - browTilt * 0.5 },
    p.hair,
    2.6
  );

  // Mouth Viseme shape (lip-sync ready)
  const my = headCenter.y + 15;
  ctx.strokeStyle = p.line;
  ctx.fillStyle = '#7F1D1D';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  if (viseme === 'O') {
    ctx.ellipse(headCenter.x, my, 4.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (viseme === 'A') {
    ctx.ellipse(headCenter.x, my, 6.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (viseme === 'E') {
    ctx.roundRect(headCenter.x - 7, my - 2.5, 14, 5, 2);
    ctx.fill();
    ctx.stroke();
  } else if (viseme === 'M') {
    ctx.moveTo(headCenter.x - 6, my);
    ctx.lineTo(headCenter.x + 6, my);
    ctx.stroke();
  } else if (viseme === 'smile' || expression === 'happy') {
    ctx.arc(headCenter.x, my - 3, 7, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else if (expression === 'sad') {
    ctx.arc(headCenter.x, my + 5, 6, Math.PI + 0.3, Math.PI * 2 - 0.3);
    ctx.stroke();
  } else {
    ctx.moveTo(headCenter.x - 5, my);
    ctx.quadraticCurveTo(headCenter.x, my + 2, headCenter.x + 5, my);
    ctx.stroke();
  }

  // Front arm
  drawLineSeg(ctx, j.rShoulder, j.rElbow, p.line, 18);
  drawLineSeg(ctx, j.rShoulder, j.rElbow, p.primaryOutfit, 13);
  drawLineSeg(ctx, j.rElbow, j.rHand, p.line, 16);
  drawLineSeg(ctx, j.rElbow, j.rHand, p.primaryOutfit, 11);
  ctx.fillStyle = p.skin;
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(j.rHand.x, j.rHand.y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export const RigCanvas: React.FC<RigCanvasProps> = ({
  mode,
  width = 720,
  height = 440,
  character,
  rigMode,
  ikEnabled,
  physicsSway,
  joints,
  expression,
  viseme,
  currentFrame,
  onionSkin,
  onionBefore,
  onionAfter,
  frames2D,
  cameraTransform,
  brushTool,
  brushColor,
  brushSize,
  showRigHandles,
  show2DLayer,
  showRigLayer,
  stageLayers,
  theme = 'light',
  backgroundColor,
  canvasRefOut,
  onUpdateJoints,
  onAddStroke,
}) => {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = canvasRefOut || internalRef;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const strokeLayerRef = useRef<HTMLCanvasElement | null>(null);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number }>({ w: width, h: height });
  const [draggingJoint, setDraggingJoint] = useState<keyof RigJoints | null>(null);
  const [draftStroke, setDraftStroke] = useState<DrawStroke | null>(null);
  const [hoverPt, setHoverPt] = useState<Vec2 | null>(null);
  const layerImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [, setLayerTick] = useState(0);
  useEffect(() => {
    for (const layer of stageLayers || []) {
      if (!layerImagesRef.current.has(layer.id)) {
        const img = new Image();
        img.onload = () => setLayerTick((t) => t + 1);
        img.src = layer.dataUrl;
        layerImagesRef.current.set(layer.id, img);
      }
    }
  }, [stageLayers]);

  // Measure container and lock canvas CSS size to exact stage aspect ratio (zero letterboxing)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const scale = Math.min(rect.width / width, rect.height / height);
      setDisplaySize({
        w: Math.max(1, Math.floor(width * scale)),
        h: Math.max(1, Math.floor(height * scale)),
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  // Main canvas render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!strokeLayerRef.current) {
      strokeLayerRef.current = document.createElement('canvas');
    }
    const strokeLayer = strokeLayerRef.current;

    const isLight = theme === 'light';
    const stageTop = backgroundColor || (isLight ? '#F8F9FB' : '#1B1E26');
    const stageBottom = isLight ? '#EBF0F6' : '#11141A';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Stage gradient background (Light animation table / Dark studio stage)
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, stageTop);
    grad.addColorStop(1, stageBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    // Apply animated camera transform
    ctx.translate(width / 2 + cameraTransform.x, height / 2 + cameraTransform.y);
    ctx.scale(cameraTransform.zoom, cameraTransform.zoom);
    ctx.translate(-width / 2, -height / 2);

    // Stage layers (inserted asset images/backgrounds) under the character
    for (const layer of stageLayers || []) {
      if (!layer.visible || currentFrame < layer.startFrame || currentFrame > layer.endFrame) continue;
      const img = layerImagesRef.current.get(layer.id);
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      const scale = layer.fit === 'cover'
        ? Math.max(width / img.naturalWidth, height / img.naturalHeight)
        : Math.min(width / img.naturalWidth, height / img.naturalHeight);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
      ctx.restore();
    }

    // Ground horizon line
    ctx.strokeStyle = isLight ? 'rgba(24,28,36,0.16)' : 'rgba(148,163,184,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-200, 394);
    ctx.lineTo(width + 200, 394);
    ctx.stroke();

    // Subtle vertical staging thirds
    ctx.strokeStyle = isLight ? 'rgba(24,28,36,0.055)' : 'rgba(148,163,184,0.065)';
    for (let x = 120; x < width; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Onion skinning for 2D frames (composited cleanly so erased segments stay erased)
    if (show2DLayer && onionSkin) {
      for (const f of frames2D) {
        const diff = f.frameIndex - currentFrame;
        if (diff < 0 && Math.abs(diff) <= onionBefore * 12) {
          drawStrokesToLayer(strokeLayer, f.strokes, width, height, '#DC2626', isLight ? 0.28 : 0.26);
          ctx.drawImage(strokeLayer, 0, 0);
        } else if (diff > 0 && diff <= onionAfter * 12) {
          drawStrokesToLayer(strokeLayer, f.strokes, width, height, '#0284C7', isLight ? 0.28 : 0.26);
          ctx.drawImage(strokeLayer, 0, 0);
        }
      }
    }

    // Rigged Character / Stickman layer
    const sway = physicsSway ? Math.sin(currentFrame * 0.22) * 4 : 0;
    if (showRigLayer) {
      renderCharacterToCtx(ctx, joints, character, rigMode, expression, viseme, sway, 1, theme);
    }

    // Active 2D strokes on current frame (true destination-out eraser on isolated layer)
    if (show2DLayer) {
      const exactFrame = frames2D.find((f) => f.frameIndex === currentFrame);
      const activeStrokes = [
        ...(exactFrame ? exactFrame.strokes : []),
        ...(draftStroke ? [draftStroke] : []),
      ];
      if (activeStrokes.length > 0) {
        drawStrokesToLayer(strokeLayer, activeStrokes, width, height);
        ctx.drawImage(strokeLayer, 0, 0);
      }
    }

    // Rig Bone Handles overlay (only in rig mode when toggled on)
    if (mode === 'rig' && showRigHandles && showRigLayer) {
      const bonePairs: Array<[keyof RigJoints, keyof RigJoints]> = [
        ['pelvis', 'torso'],
        ['torso', 'neck'],
        ['neck', 'head'],
        ['neck', 'lShoulder'],
        ['lShoulder', 'lElbow'],
        ['lElbow', 'lHand'],
        ['neck', 'rShoulder'],
        ['rShoulder', 'rElbow'],
        ['rElbow', 'rHand'],
        ['pelvis', 'lHip'],
        ['lHip', 'lKnee'],
        ['lKnee', 'lFoot'],
        ['pelvis', 'rHip'],
        ['rHip', 'rKnee'],
        ['rKnee', 'rFoot'],
      ];
      ctx.strokeStyle = isLight ? 'rgba(37,99,235,0.62)' : 'rgba(96,165,250,0.6)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      for (const [a, b] of bonePairs) {
        ctx.beginPath();
        ctx.moveTo(joints[a].x, joints[a].y);
        ctx.lineTo(joints[b].x, joints[b].y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      for (const key of JOINT_ORDER) {
        const pt = joints[key];
        const isEnd = key === 'lHand' || key === 'rHand' || key === 'lFoot' || key === 'rFoot' || key === 'head';
        ctx.fillStyle = draggingJoint === key ? '#D97706' : isEnd ? '#2563EB' : '#FFFFFF';
        ctx.strokeStyle = isLight ? '#181C24' : '#0F172A';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isEnd ? 6.5 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Live exact-position brush / eraser preview ring in 2D mode
    if (mode === '2d' && hoverPt) {
      const radius = Math.max(2, (brushTool === 'eraser' ? brushSize * 3 : brushSize) / 2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(hoverPt.x, hoverPt.y, radius, 0, Math.PI * 2);
      if (brushTool === 'eraser') {
        ctx.fillStyle = isLight ? 'rgba(255,255,255,0.4)' : 'rgba(15,23,42,0.35)';
        ctx.fill();
        ctx.strokeStyle = isLight ? '#181C24' : '#F8FAFC';
        ctx.lineWidth = 1.25 / (cameraTransform.zoom || 1);
        ctx.setLineDash([4, 3]);
      } else {
        ctx.strokeStyle = brushColor;
        ctx.lineWidth = 1.25 / (cameraTransform.zoom || 1);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Subtle safe-action frame border
    ctx.strokeStyle = isLight ? 'rgba(24,28,36,0.09)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 18, width - 36, height - 36);
  }, [
    backgroundColor,
    brushColor,
    brushSize,
    brushTool,
    cameraTransform,
    stageLayers,
    canvasRef,
    character,
    currentFrame,
    draftStroke,
    draggingJoint,
    expression,
    frames2D,
    height,
    hoverPt,
    joints,
    mode,
    onionAfter,
    onionBefore,
    onionSkin,
    physicsSway,
    rigMode,
    show2DLayer,
    showRigHandles,
    showRigLayer,
    theme,
    viseme,
    width,
  ]);

  const toStageCoords = (e: React.MouseEvent<HTMLCanvasElement>): Vec2 => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    const sx = ((e.clientX - rect.left) / rect.width) * width;
    const sy = ((e.clientY - rect.top) / rect.height) * height;
    const zoom = cameraTransform.zoom || 1;
    return {
      x: (sx - (width / 2 + cameraTransform.x)) / zoom + width / 2,
      y: (sy - (height / 2 + cameraTransform.y)) / zoom + height / 2,
    };
  };

  const handlePointerDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toStageCoords(e);
    setHoverPt(pt);
    if (mode === '2d') {
      setDraftStroke({
        id: uid('str'),
        color: brushColor,
        width: brushTool === 'eraser' ? brushSize * 3 : brushSize,
        opacity: brushTool === 'brush' ? 0.85 : 1,
        tool: brushTool,
        points: [pt],
      });
      return;
    }
    // Find nearest rig joint
    let closest: keyof RigJoints | null = null;
    let best = 20;
    for (const key of JOINT_ORDER) {
      const d = Math.hypot(pt.x - joints[key].x, pt.y - joints[key].y);
      if (d < best) {
        best = d;
        closest = key;
      }
    }
    if (closest) setDraggingJoint(closest);
  };

  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toStageCoords(e);
    if (mode === '2d') {
      setHoverPt(pt);
    }
    if (mode === '2d' && draftStroke) {
      setDraftStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
      return;
    }
    if (mode === 'rig' && draggingJoint) {
      const next = { ...joints };
      if (draggingJoint === 'pelvis') {
        const dx = pt.x - joints.pelvis.x;
        const dy = pt.y - joints.pelvis.y;
        JOINT_ORDER.forEach((k) => {
          next[k] = { x: joints[k].x + dx, y: joints[k].y + dy };
        });
      } else if (ikEnabled && draggingJoint === 'lHand') {
        const solved = solveTwoBoneIK(joints.lShoulder, pt, 54, 54, 1);
        next.lElbow = solved.mid;
        next.lHand = solved.end;
      } else if (ikEnabled && draggingJoint === 'rHand') {
        const solved = solveTwoBoneIK(joints.rShoulder, pt, 54, 54, -1);
        next.rElbow = solved.mid;
        next.rHand = solved.end;
      } else if (ikEnabled && draggingJoint === 'lFoot') {
        const solved = solveTwoBoneIK(joints.lHip, pt, 58, 58, 1);
        next.lKnee = solved.mid;
        next.lFoot = solved.end;
      } else if (ikEnabled && draggingJoint === 'rFoot') {
        const solved = solveTwoBoneIK(joints.rHip, pt, 58, 58, -1);
        next.rKnee = solved.mid;
        next.rFoot = solved.end;
      } else {
        next[draggingJoint] = pt;
      }
      onUpdateJoints(next);
    }
  };

  const handlePointerUp = () => {
    if (mode === '2d' && draftStroke) {
      if (draftStroke.points.length >= 1) {
        onAddStroke(draftStroke);
      }
      setDraftStroke(null);
    }
    setDraggingJoint(null);
  };

  const handleMouseLeave = () => {
    setHoverPt(null);
    handlePointerUp();
  };

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex items-center justify-center min-h-0 min-w-0"
    >
      <div className="rounded-lg border cs-border cs-shadow-panel overflow-hidden shrink-0">
        <canvas
          ref={canvasRef}
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onMouseLeave={handleMouseLeave}
          className="block select-none"
          style={{
            width: `${displaySize.w}px`,
            height: `${displaySize.h}px`,
            cursor: mode === '2d' ? 'crosshair' : draggingJoint ? 'grabbing' : 'grab',
          }}
        />
      </div>
    </div>
  );
};
