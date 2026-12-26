export type Point = { x: number; y: number };

export type Polyline = Point[];

export type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type PlotterMachineSettings = {
  bedWidth: number;
  bedHeight: number;
  margin: number;
  penDownZ: number;
  penUpZ: number;
  drawSpeed: number;
  travelSpeed: number;
  zHopSpeed: number;
  startGcode: string;
  endGcode: string;
  /** Probe the drawing area before plotting; off means homing only. */
  bedLeveling?: boolean;
  /** Replace the default Z home touch with a probe at customProbeX/Y. */
  customProbe?: boolean;
  /** Custom Z probe X in nozzle space, mm. Undefined means the bed centre. */
  customProbeX?: number;
  /** Custom Z probe Y in nozzle space, mm. Undefined means the bed centre. */
  customProbeY?: number;
  /** Shift G-code from pen space to nozzle space using each pen's nozzle distance. Undefined means on. */
  nozzleOffset?: boolean;
  /** Nozzle to pen distance along Y, mm, for pens that follow the machine. Undefined means the default. */
  nozzleDistance?: number;
};

export type PlotJobStats = {
  pathCount: number;
  segmentCount: number;
  drawLengthMm: number;
  travelLengthMm: number;
  bounds: Bounds;
};

/**
 * Object placement on the bed. The pivot is the center of the raw path
 * bounding box; `x`/`y` is where that pivot lands in bed coordinates (mm, Y up).
 */
export type ObjectTransform = {
  x: number;
  y: number;
  /** Percent, always positive; mirroring is expressed with flipX / flipY. */
  scaleX: number;
  scaleY: number;
  /** Counter-clockwise degrees in bed space. */
  rotationDeg: number;
  flipX: boolean;
  flipY: boolean;
};

export type TextAlign = "left" | "center" | "right" | "justify";

export type TextVAlign = "top" | "middle" | "bottom";

export type TextSource = {
  type: "text";
  text: string;
  font: string;
  /** Cap height in mm. */
  size: number;
  letterSpacing: number;
  lineSpacing: number;
  align: TextAlign;
  layout?: TextLayout;
  /**
   * Area text: when set, lines wrap to this width (mm) and the object frame is the
   * text box instead of the ink bounds. Unset means point text.
   */
  boxWidth?: number;
  /** Area text height in mm; unset grows with the text. Lines past the bottom are hidden. */
  boxHeight?: number;
  /** Vertical placement of the text inside a fixed-height box. */
  vAlign?: TextVAlign;
  /** Circle layout: radius of the baseline in mm. */
  radius?: number;
  /** Circle layout: angle of the text centre, degrees clockwise from the top (or bottom when inside). */
  startAngle?: number;
  /** Circle layout: write along the inside (bottom arc) so letters read upright. */
  inside?: boolean;
  /** Path layout: object whose longest path guides the baseline. */
  pathObjectId?: string;
  /** Path layout: distance from the start of the path, mm. */
  pathOffset?: number;
  pathReverse?: boolean;
  /** Outline fonts only: draw the contour, or the contour plus hatch lines. */
  render?: "outline" | "fill";
  /** Outline fonts, fill mode: distance between hatch lines in mm. */
  fillSpacing?: number;
  /** Outline fonts: pen line width in mm, used to keep the ink inside the letter edge. */
  penWidth?: number;
};

export type TextLayout = "line" | "circle" | "path";

export type ShapeKind = "rect" | "ellipse" | "line" | "polygon" | "star" | "spiral";

export type ShapeSource = {
  type: "shape";
  shape: ShapeKind;
  /** Polygon sides, star points or spiral turns. */
  count: number;
};

export type TraceMode = "hybrid" | "centerline" | "contour" | "hatch";

export type TraceSettings = {
  mode: TraceMode;
  /** Manual dark threshold (0-255), used when autoThreshold is off. */
  threshold: number;
  autoThreshold: boolean;
  /** Local (adaptive) threshold for uneven scans. */
  adaptive: boolean;
  invert: boolean;
  /** Blur radius in pixels applied before thresholding. */
  blur: number;
  /** Contrast gain in percent (100 = unchanged). */
  contrast: number;
  /** Remove ink specks and fill holes smaller than this many pixels. */
  despeckle: number;
  /** Curve smoothing passes. */
  smooth: number;
  /** Douglas-Peucker tolerance in pixels. */
  simplify: number;
  /** Drop paths shorter than this many pixels. */
  minLength: number;
  /** Remove skeleton branches shorter than this many pixels. */
  spur: number;
  /** Areas thicker than this (px) are filled with hatching instead of traced as a line. */
  thickMin: number;
  /** Spacing of the fill lines inside thick areas, in pixels. */
  fillSpacing: number;
  /** Tonal hatch line spacing in pixels. */
  hatchSpacing: number;
  hatchAngle: number;
  /** Number of tone levels (extra passes rotated). */
  hatchLevels: number;
};

export type TraceSource = {
  type: "trace";
  imageId: string;
  settings: TraceSettings;
  /** Show the source image as a faint backdrop on the canvas. */
  showImage?: boolean;
};

export type CalibrationPattern = "grid" | "ruler" | "boxes" | "levelling";

export type CalibrationSource = {
  type: "calibration";
  pattern: CalibrationPattern;
};

export type ImportSource = { type: "svg" } | { type: "stl" } | { type: "freehand" };

export type ObjectSource =
  | ImportSource
  | TextSource
  | ShapeSource
  | TraceSource
  | CalibrationSource;

export type ObjectKind = ObjectSource["type"];

export type PlotObject = {
  id: string;
  name: string;
  source: ObjectSource;
  rawPaths: Polyline[];
  transform: ObjectTransform;
  visible: boolean;
  locked: boolean;
  /** Pen used to draw this object; undefined means the first pen. */
  penId?: string;
  /** Line pitch used by the fill that made this object, mm. */
  fillSpacing?: number;
  /** How many times this object is drawn (1 to 10). Multiplies the pen and project passes. */
  passes?: number;
};

export type PaperPreset = "a4" | "a5" | "a6" | "card" | "square" | "custom";

export type PaperSettings = {
  preset: PaperPreset;
  landscape: boolean;
  /** Paper size in mm, portrait orientation, used when preset is custom. */
  width: number;
  height: number;
  /** Safe margin inside the paper, in mm. */
  margin: number;
  /** Paper centre offset from the bed centre, in mm. */
  offsetX: number;
  offsetY: number;
  /** Paper colour for the preview only, hex. Undefined means white. */
  color?: string;
};

export type Pen = {
  id: string;
  name: string;
  color: string;
  /** Pen-down Z for this pen, mm. Lower means more pressure. */
  downZ?: number;
  /** Tip width in mm. Undefined means the default tip. */
  tipSize?: number;
  /** Distance from nozzle to pen along Y, mm. Undefined follows the machine. */
  nozzleDistance?: number;
  /** Draw speed for this pen, mm/s. Undefined follows the machine. */
  drawSpeed?: number;
  /** How many times everything drawn with this pen is repeated (1 to 10). */
  passes?: number;
};

/** Repeats the whole job, for example to print several copies on fresh paper. */
export type RepeatSettings = {
  /** Number of times the job is drawn (1 to 10). */
  count: number;
  /** Pause (M400 U1) before every repeat after the first. */
  pause: boolean;
};

export type HopSettings = {
  enabled: boolean;
  /** Moves shorter than this (mm) use the near lift height. */
  threshold: number;
  /** Pen-up Z for short moves, mm. */
  nearZ: number;
  /** Pen-up Z for long moves, mm; undefined follows the machine pen-up Z. */
  farZ?: number;
};

/** Top-down photo of the bed, shown as a preview overlay only. */
export type BedPhotoSettings = {
  imageId: string;
  /** Overlay opacity from 0 to 1. */
  opacity: number;
};

export type PlotDocument = {
  name: string;
  objects: PlotObject[];
  paper?: PaperSettings;
  pens?: Pen[];
  hop?: HopSettings;
  repeat?: RepeatSettings;
  bedPhoto?: BedPhotoSettings;
};
