export interface FilterRecipe {
  /** -100 to 100 */
  brightness: number;
  /** -100 to 100 */
  contrast: number;
  /** -100 to 100 */
  saturation: number;
  /** -100 to 100 (boosts muted colors more than already-saturated ones) */
  vibrance: number;
  /** -100 (cool) to 100 (warm) */
  warmth: number;
  /** 0 to 100 (lifted matte blacks) */
  fade: number;
  /** 0 to 100 (local micro-contrast / sharpness) */
  clarity: number;
  /** 0 to 100 */
  vignette: number;
  /** 0 to 1 monochrome conversion blend */
  monochrome: number;
  /** -100 to 100 shadow lift/depth adjustment */
  shadows?: number;
  /** -100 to 100 highlight recovery/boost adjustment */
  highlights?: number;
  /** 0 to 100 optical portrait background bokeh strength */
  backgroundBlur?: number;
  /** Per-channel shadow tint offsets (-0.3 to 0.3) */
  shadowTint: [number, number, number];
  /** Per-channel highlight tint offsets (-0.3 to 0.3) */
  highlightTint: [number, number, number];
}

export interface FilterPreset {
  id: string;
  name: string;
  defaultName: string;
  enabled: boolean;
  /** True for Original (always visible and cannot be deleted or reordered past slot 0) */
  isOriginal?: boolean;
  /** True for user-created presets */
  isCustom?: boolean;
  /** Optional per-filter starting intensity (10 to 100). When omitted, uses global default. */
  defaultIntensity?: number;
  recipe: FilterRecipe;
}

export interface Adjustments {
  /** -100 to 100 */
  brightness: number;
  /** -100 to 100 */
  contrast: number;
  /** -100 to 100 shadow lift/depth */
  shadows: number;
  /** -100 to 100 highlight recovery/boost */
  highlights: number;
  /** 0 to 100 local micro-contrast / sharpness */
  clarity: number;
  /** -100 to 100 */
  saturation: number;
  /** -100 to 100 */
  warmth: number;
  /** 0 to 100 */
  vignette: number;
}

export interface CropRect {
  /** Normalized 0..1 relative to rotated/flipped image bounds */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type AspectRatioOption = 'original' | 'free' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

export interface CropState {
  rect: CropRect;
  /** Quarter turns clockwise: 0, 1, 2, 3 */
  rotateSteps: number;
  /** Fine straighten angle in degrees: -45 to 45 */
  straighten: number;
  flipX: boolean;
  flipY: boolean;
  aspectRatio: AspectRatioOption;
}

export interface FocusPoint {
  /** Normalized 0..1 relative to displayed image */
  x: number;
  y: number;
}

export interface EditState {
  filterId: string;
  /** 0 to 100 */
  filterIntensity: number;
  adjustments: Adjustments;
  crop: CropState;
  /** Subject focus center for Portrait bokeh */
  focusPoint?: FocusPoint;
}

export type ToolTab = 'filters' | 'adjust' | 'crop';
export type AdjustKey = keyof Adjustments;
export type ThemeMode = 'dark' | 'light';
export type CompareMode = 'off' | 'original' | 'split';

export interface SamplePhoto {
  id: string;
  title: string;
  subtitle: string;
  url: string;
}

export interface LoadedImageInfo {
  name: string;
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  isSample?: boolean;
}
