export type WorkspaceId = 'design' | 'animation';

export type AnimationMode = '2d' | 'rig' | '3d' | 'storyboard' | 'characters';

export type DesignTool =
  | 'select'
  | 'frame'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'line'
  | 'pen'
  | 'text'
  | 'image';

export type ElementType =
  | 'frame'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'line'
  | 'path'
  | 'text'
  | 'image'
  | 'group';

export type PrototypeTrigger = 'click' | 'hover';
export type PrototypeTransition = 'instant' | 'dissolve' | 'slide-left' | 'slide-up' | 'zoom';

export interface PrototypeInteraction {
  id: string;
  trigger: PrototypeTrigger;
  targetFrameId: string;
  transition: PrototypeTransition;
  durationMs: number;
  easing: 'ease' | 'ease-in-out' | 'linear';
}

export interface GradientFill {
  type: 'linear';
  angle: number;
  from: string;
  to: string;
}

export interface DropShadow {
  enabled: boolean;
  x: number;
  y: number;
  blur: number;
  color: string;
}

export interface ImageAdjustments {
  brightness: number; // 100 default
  contrast: number;   // 100 default
  saturation: number; // 100 default
  grayscale: number;  // 0 default
  cropZoom: number;   // 1 default
}

export interface AutoLayoutConfig {
  enabled: boolean;
  direction: 'row' | 'column';
  gap: number;
  padding: number;
  align: 'start' | 'center' | 'end';
}

export interface DesignElement {
  id: string;
  type: ElementType;
  name: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  fill: string;
  fillTokenId?: string;
  fillGradient?: GradientFill;
  stroke: string;
  strokeTokenId?: string;
  strokeWidth: number;
  strokeDash?: string;
  cornerRadius: number;
  shadow: DropShadow;
  // Path data (relative to x, y)
  points?: Array<{ x: number; y: number }>;
  closed?: boolean;
  polygonSides?: number;
  // Text properties
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number;
  textAlign?: 'left' | 'center' | 'right';
  textDecoration?: 'none' | 'underline' | 'line-through';
  textStyleTokenId?: string;
  // Image properties
  imageSrc?: string;
  imageAdjust?: ImageAdjustments;
  // Frame & Layout properties
  autoLayout?: AutoLayoutConfig;
  constraints?: {
    horizontal: 'left' | 'right' | 'center' | 'scale';
    vertical: 'top' | 'bottom' | 'center' | 'scale';
  };
  clipContent?: boolean;
  // Component link
  componentId?: string;
  // Prototype links
  interactions?: PrototypeInteraction[];
}

export interface DesignPage {
  id: string;
  name: string;
  elements: DesignElement[];
}

export interface ColorToken {
  id: string;
  name: string;
  value: string;
}

export interface TypographyToken {
  id: string;
  name: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: number;
}

export interface SpacingToken {
  id: string;
  name: string;
  value: number;
  kind: 'spacing' | 'radius';
}

export interface DesignComponentDef {
  id: string;
  name: string;
  description: string;
  variant: string;
  elementSnapshot: DesignElement;
}

export interface DesignDocument {
  pages: DesignPage[];
  activePageId: string;
  gridVisible: boolean;
  gridSize: number;
  rulersVisible: boolean;
  snapToGrid: boolean;
  snapToObjects: boolean;
  colorTokens: ColorToken[];
  typographyTokens: TypographyToken[];
  spacingTokens: SpacingToken[];
  components: DesignComponentDef[];
}

// =====================================
// Animation Studio Types
// =====================================

export type AnimationStyleCategory = '2d' | '3d' | 'motion';

export interface AnimationStyleDef {
  id: string;
  name: string;
  category: AnimationStyleCategory;
  defaultEngine: '2d' | 'rig' | '3d';
  defaultFps: number;
  description: string;
  renderingProfile: string;
  accentHex: string;
}

export interface AnimationGenreDef {
  id: string;
  name: string;
  description: string;
  suggestedFraming: string;
  pacingHint: string;
  colorMood: string;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface DrawStroke {
  id: string;
  color: string;
  width: number;
  opacity: number;
  tool: 'brush' | 'ink' | 'eraser';
  points: Vec2[];
}

export interface Frame2D {
  frameIndex: number;
  strokes: DrawStroke[];
  label?: string;
}

export type ExpressionId =
  | 'neutral'
  | 'happy'
  | 'angry'
  | 'sad'
  | 'surprised'
  | 'determined';

export type VisemeId = 'rest' | 'A' | 'E' | 'O' | 'M' | 'smile';

export interface RigJoints {
  pelvis: Vec2;
  torso: Vec2;
  neck: Vec2;
  head: Vec2;
  lShoulder: Vec2;
  lElbow: Vec2;
  lHand: Vec2;
  rShoulder: Vec2;
  rElbow: Vec2;
  rHand: Vec2;
  lHip: Vec2;
  lKnee: Vec2;
  lFoot: Vec2;
  rHip: Vec2;
  rKnee: Vec2;
  rFoot: Vec2;
}

export interface RigPose {
  id: string;
  name: string;
  category: 'idle' | 'action' | 'emotion' | 'custom';
  joints: RigJoints;
  expression: ExpressionId;
  viseme: VisemeId;
}

export interface RigKeyframe {
  frame: number;
  joints: RigJoints;
  expression: ExpressionId;
  viseme: VisemeId;
  easing: 'linear' | 'ease-in-out' | 'step';
}

export interface Transform3DKeyframe {
  frame: number;
  objectId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  easing: 'linear' | 'ease-in-out' | 'step';
}

export interface SceneObject3D {
  id: string;
  name: string;
  kind: 'character-3d' | 'prop-crate' | 'prop-arch' | 'prop-lamp' | 'prop-tree' | 'hybrid-2d-card';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  visible: boolean;
  characterId?: string;
}

export interface CameraKeyframe {
  frame: number;
  x: number;
  y: number;
  zoom: number;
  easing: 'linear' | 'ease-in-out' | 'step';
}

export interface StageLayer {
  id: string;
  assetId: string;
  name: string;
  dataUrl: string;
  fit: 'cover' | 'contain';
  opacity: number;
  visible: boolean;
  startFrame: number;
  endFrame: number;
}

export interface AudioTrack {
  id: string;
  name: string;
  kind: 'voiceover' | 'sfx' | 'music';
  volume: number; // 0..1
  muted: boolean;
  locked: boolean;
  startFrame: number;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  peaks: number[]; // Normalized 0..1 waveform peaks
  dataUrl?: string; // Audio blob/data URL if imported locally
}

export interface TrackState {
  id: 'rig' | '2d' | '3d' | 'camera';
  name: string;
  visible: boolean;
  locked: boolean;
  muted: boolean;
}

export type ShotFraming = 'Wide' | 'Medium' | 'Close-Up' | 'Over-Shoulder' | 'Dutch Angle';

export interface StoryboardScene {
  id: string;
  order: number;
  title: string;
  description: string;
  dialogue: string;
  styleId: string;
  genreId: string;
  framing: ShotFraming;
  durationFrames: number;
  transition: 'Cut' | 'Cross Dissolve' | 'Fade Black' | 'Wipe';
  characterId?: string;
  backgroundColor: string;
  backgroundLabel: string;
  propNotes: string;
}

// =====================================
// Reference-Based Character Consistency
// =====================================

export type ReferenceSlotType =
  | 'front'
  | 'side'
  | 'back'
  | 'three-quarter'
  | 'face-closeup'
  | 'full-body'
  | 'clothing'
  | 'expression'
  | 'pose';

export interface CharacterReferenceItem {
  id: string;
  slot: ReferenceSlotType;
  label: string;
  imageSrc?: string;
  notes: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  description: string;
  proportions: string;
  faceStructure: string;
  eyeShape: string;
  eyebrowShape: string;
  noseAndMouth: string;
  hairStyle: string;
  clothing: string;
  accessories: string;
  heightRatio: string;
  definingTraits: string;
  palette: {
    skin: string;
    hair: string;
    primaryOutfit: string;
    secondaryOutfit: string;
    accent: string;
    line: string;
  };
  parts: Array<{ name: string; rigged: boolean; visible: boolean }>;
  references: CharacterReferenceItem[];
  savedPoses: RigPose[];
  defaultExpression: ExpressionId;
}

export interface AnimationDocument {
  activeMode: AnimationMode;
  styleId: string;
  genreId: string;
  fps: number;
  totalFrames: number;
  currentFrame: number;
  loop: boolean;
  onionSkin: boolean;
  onionFramesBefore: number;
  onionFramesAfter: number;
  rigMode: 'puppet' | 'stickman';
  ikEnabled: boolean;
  physicsSway: boolean;
  activeCharacterId: string;
  activeBrushColor: string;
  activeBrushSize: number;
  activeBrushTool: 'brush' | 'ink' | 'eraser';
  frames2D: Frame2D[];
  rigKeyframes: RigKeyframe[];
  cameraKeyframes: CameraKeyframe[];
  scene3DObjects: SceneObject3D[];
  transform3DKeyframes: Transform3DKeyframe[];
  hybrid2DEnabled: boolean;
  audioTracks: AudioTrack[];
  tracks: TrackState[];
  storyboardScenes: StoryboardScene[];
  lightingPreset: 'studio' | 'golden' | 'moonlight';
  stageLayers?: StageLayer[];
}

// =====================================
// Shared Asset Library
// =====================================

export type AssetCategory =
  | 'characters'
  | 'references'
  | 'poses'
  | 'expressions'
  | 'illustrations'
  | 'images'
  | 'backgrounds'
  | 'props'
  | '3d-models'
  | 'textures'
  | 'audio'
  | 'video'
  | 'fonts'
  | 'palettes'
  | 'components'
  | 'templates'
  | 'animation-clips';

export interface AssetItem {
  id: string;
  name: string;
  category: AssetCategory;
  folder: string;
  tags: string[];
  favorite: boolean;
  format: string;
  sizeLabel: string;
  compatibility: 'editable' | 'partial' | 'preview' | 'unsupported';
  dataUrl?: string;
  colors?: string[];
  description: string;
  createdAt: string;
}

// =====================================
// Project & Settings
// =====================================

export interface StudioProject {
  id: string;
  name: string;
  description: string;
  version: string;
  updatedAt: string;
  createdAt: string;
  activeWorkspace: WorkspaceId;
  design: DesignDocument;
  animation: AnimationDocument;
  characters: CharacterProfile[];
  assets: AssetItem[];
}

export interface StudioSettings {
  theme: 'dark' | 'light';
  autoSaveIntervalSec: number;
  defaultFps: number;
  defaultGridSize: number;
  defaultSnapToGrid: boolean;
  defaultSnapToObjects: boolean;
  showWelcomeTips: boolean;
}

export interface ToastNotice {
  id: string;
  title: string;
  message?: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}
