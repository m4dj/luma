import { Adjustments, CropState, FilterPreset, FilterRecipe, FocusPoint } from '../types/editor';
import { EMPTY_RECIPE, DEFAULT_FOCUS_POINT } from '../data/defaultFilters';

const APERTURE_STOPS = [16, 11, 8, 5.6, 4, 2.8, 2.2, 2.0, 1.8, 1.6, 1.4];

/**
 * Maps slider intensity (0..100%) to authentic portrait lens aperture f-stops (f/16 .. f/1.4).
 */
export function intensityToApertureLabel(intensityPct: number): string {
  const clamped = Math.max(0, Math.min(100, intensityPct));
  const idx = Math.round((clamped / 100) * (APERTURE_STOPS.length - 1));
  const f = APERTURE_STOPS[idx];
  return Number.isInteger(f) ? `f/${f}` : `f/${f.toFixed(1)}`;
}

/**
 * Computes the uniform scale needed so a rotated rectangle of size (w, h)
 * rotated by angleDeg completely fills the original (w, h) viewport with zero empty corners.
 */
export function getStraightenCoverScale(w: number, h: number, angleDeg: number): number {
  const rad = (Math.abs(angleDeg) * Math.PI) / 180;
  if (rad < 0.0001 || w <= 0 || h <= 0) return 1;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scaleX = (w * cos + h * sin) / w;
  const scaleY = (w * sin + h * cos) / h;
  return Math.max(scaleX, scaleY);
}

/**
 * Returns the pixel dimensions of the image after 90° quarter-turns.
 */
export function getRotatedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  rotateSteps: number
): { width: number; height: number } {
  const normalized = ((rotateSteps % 4) + 4) % 4;
  if (normalized === 1 || normalized === 3) {
    return { width: naturalHeight, height: naturalWidth };
  }
  return { width: naturalWidth, height: naturalHeight };
}

/**
 * Combines base filter recipe (scaled by intensity 0..100) with user adjustments.
 */
export function combineRecipe(
  recipe: FilterRecipe,
  intensityPct: number,
  adjustments: Adjustments
): FilterRecipe {
  const t = Math.max(0, Math.min(1, intensityPct / 100));
  return {
    brightness: recipe.brightness * t + adjustments.brightness,
    contrast: recipe.contrast * t + adjustments.contrast,
    saturation: recipe.saturation * t + adjustments.saturation,
    vibrance: recipe.vibrance * t,
    warmth: recipe.warmth * t + adjustments.warmth,
    fade: recipe.fade * t,
    clarity: Math.min(100, recipe.clarity * t + adjustments.clarity),
    vignette: Math.min(100, recipe.vignette * t + adjustments.vignette),
    monochrome: recipe.monochrome * t,
    shadows: (recipe.shadows ?? 0) * t + adjustments.shadows,
    highlights: (recipe.highlights ?? 0) * t + adjustments.highlights,
    backgroundBlur: (recipe.backgroundBlur ?? 0) * t,
    shadowTint: [
      recipe.shadowTint[0] * t,
      recipe.shadowTint[1] * t,
      recipe.shadowTint[2] * t,
    ],
    highlightTint: [
      recipe.highlightTint[0] * t,
      recipe.highlightTint[1] * t,
      recipe.highlightTint[2] * t,
    ],
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Fast separable 1-pass box-blur unsharp clarity boost (radius 2px scaled gently).
 */
function applyClarity(data: Uint8ClampedArray, width: number, height: number, amount: number): void {
  if (amount <= 0.5 || width < 8 || height < 8) return;
  const strength = (amount / 100) * 1.15;
  const len = width * height;
  const lum = new Float32Array(len);

  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    lum[i] = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
  }

  // Horizontal blur pass
  const tmp = new Float32Array(len);
  const r = width > 700 ? 2 : 1;
  const win = r * 2 + 1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    let sum = 0;
    for (let dx = -r; dx <= r; dx++) {
      const x = dx < 0 ? 0 : dx >= width ? width - 1 : dx;
      sum += lum[rowOffset + x];
    }
    tmp[rowOffset] = sum / win;
    for (let x = 1; x < width; x++) {
      const addX = x + r >= width ? width - 1 : x + r;
      const remX = x - r - 1 < 0 ? 0 : x - r - 1;
      sum += lum[rowOffset + addX] - lum[rowOffset + remX];
      tmp[rowOffset + x] = sum / win;
    }
  }

  // Vertical blur + midtone-weighted high-pass add
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let dy = -r; dy <= r; dy++) {
      const y = dy < 0 ? 0 : dy >= height ? height - 1 : dy;
      sum += tmp[y * width + x];
    }
    for (let y = 0; y < height; y++) {
      if (y > 0) {
        const addY = y + r >= height ? height - 1 : y + r;
        const remY = y - r - 1 < 0 ? 0 : y - r - 1;
        sum += tmp[addY * width + x] - tmp[remY * width + x];
      }
      const p = y * width + x;
      const blurred = sum / win;
      const detail = lum[p] - blurred;
      // Weight midtones strongest to avoid harsh highlight halos
      const normLum = lum[p] / 255;
      const midWeight = 1 - Math.abs(normLum - 0.5) * 1.45;
      const delta = detail * strength * Math.max(0.2, midWeight);

      const idx = p * 4;
      data[idx] = clampByte(data[idx] + delta);
      data[idx + 1] = clampByte(data[idx + 1] + delta);
      data[idx + 2] = clampByte(data[idx + 2] + delta);
    }
  }
}

/**
 * Applies smooth, edge-bleed-free optical portrait bokeh centered on focusPoint.
 * Uses hardware blur when supported with a downscale/upscale fallback for older WebKit builds.
 */
function applyPortraitBokeh(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  amount: number,
  focusPoint: FocusPoint = DEFAULT_FOCUS_POINT,
  aiBackgroundMask?: HTMLCanvasElement | null
): void {
  if (amount <= 0.5 || width < 16 || height < 16) return;

  const maxDim = Math.max(width, height);
  // Downscale intermediate blur buffer for fast, creamy lens bokeh even on 4K–8K exports
  const targetMax = Math.min(maxDim, Math.max(420, Math.min(1040, Math.round(maxDim * 0.36))));
  const scale = targetMax / maxDim;
  const bw = Math.max(8, Math.round(width * scale));
  const bh = Math.max(8, Math.round(height * scale));
  const blurRadius = Math.max(1.2, (amount / 100) * maxDim * 0.022 * scale);
  const pad = Math.ceil(blurRadius * 2.2) + 2;

  // 1. Padded source buffer with clamped edge strips so blur never bleeds dark borders inward
  const padded = document.createElement('canvas');
  padded.width = bw + pad * 2;
  padded.height = bh + pad * 2;
  const pctx = padded.getContext('2d');
  if (!pctx) return;

  pctx.imageSmoothingEnabled = true;
  pctx.imageSmoothingQuality = 'high';
  // Center image
  pctx.drawImage(ctx.canvas, 0, 0, width, height, pad, pad, bw, bh);
  // Clamped edge borders (top, bottom, left, right)
  pctx.drawImage(ctx.canvas, 0, 0, width, 1, pad, 0, bw, pad);
  pctx.drawImage(ctx.canvas, 0, height - 1, width, 1, pad, pad + bh, bw, pad);
  pctx.drawImage(ctx.canvas, 0, 0, 1, height, 0, pad, pad, bh);
  pctx.drawImage(ctx.canvas, width - 1, 0, 1, height, pad + bw, pad, pad, bh);
  // Corner pixels
  pctx.drawImage(ctx.canvas, 0, 0, 1, 1, 0, 0, pad, pad);
  pctx.drawImage(ctx.canvas, width - 1, 0, 1, 1, pad + bw, 0, pad, pad);
  pctx.drawImage(ctx.canvas, 0, height - 1, 1, 1, 0, pad + bh, pad, pad);
  pctx.drawImage(ctx.canvas, width - 1, height - 1, 1, 1, pad + bw, pad + bh, pad, pad);

  // 2. Blur pass
  const blurred = document.createElement('canvas');
  blurred.width = bw;
  blurred.height = bh;
  const bctx = blurred.getContext('2d');
  if (!bctx) return;

  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'high';
  const supportsCssFilter = typeof bctx.filter === 'string';
  if (supportsCssFilter) {
    bctx.filter = `blur(${blurRadius.toFixed(1)}px)`;
    bctx.drawImage(padded, pad, pad, bw, bh, 0, 0, bw, bh);
    bctx.filter = 'none';
  } else {
    // Fallback multi-pass downscale/upscale smoothing
    const tinyW = Math.max(4, Math.round(bw / Math.max(2, blurRadius * 0.65)));
    const tinyH = Math.max(4, Math.round(bh / Math.max(2, blurRadius * 0.65)));
    const tiny = document.createElement('canvas');
    tiny.width = tinyW;
    tiny.height = tinyH;
    const tctx = tiny.getContext('2d');
    if (!tctx) return;
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(padded, pad, pad, bw, bh, 0, 0, tinyW, tinyH);
    bctx.drawImage(tiny, 0, 0, tinyW, tinyH, 0, 0, bw, bh);
  }

  // 3. Apply background blur mask (AI person silhouette when available, else elliptical tap-to-focus mask)
  bctx.save();
  bctx.globalCompositeOperation = 'destination-in';
  if (aiBackgroundMask) {
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(aiBackgroundMask, 0, 0, aiBackgroundMask.width, aiBackgroundMask.height, 0, 0, bw, bh);
  } else {
    const fx = Math.max(0.05, Math.min(0.95, focusPoint.x)) * bw;
    const fy = Math.max(0.05, Math.min(0.95, focusPoint.y)) * bh;
    const isPortrait = bh >= bw;
    // Slightly tighter sharp zone at stronger aperture (lower f-stop)
    const tighten = 1 - (amount / 100) * 0.16;
    const rx = (isPortrait ? 0.28 : 0.24) * bw * tighten;
    const ry = (isPortrait ? 0.37 : 0.35) * bh * tighten;

    bctx.translate(fx, fy);
    bctx.scale(1, ry / Math.max(1, rx));
    const grad = bctx.createRadialGradient(0, 0, rx * 0.38, 0, 0, rx * 1.48);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.28, 'rgba(0, 0, 0, 0.08)');
    grad.addColorStop(0.56, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.85)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 1)');
    bctx.fillStyle = grad;
    const cover = Math.max(bw, bh) * 3;
    bctx.fillRect(-cover, -cover, cover * 2, cover * 2);
  }
  bctx.restore();

  // 4. Composite blurred background cleanly over sharp subject
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(blurred, 0, 0, bw, bh, 0, 0, width, height);
  ctx.restore();
}

/**
 * Applies color grading, tonal adjustments, clarity, vignette, and optional portrait bokeh onto Canvas 2D pixels.
 */
export function applyColorPipeline(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  combined: FilterRecipe,
  focusPoint?: FocusPoint,
  aiBackgroundMask?: HTMLCanvasElement | null
): void {
  const hasBlur = (combined.backgroundBlur ?? 0) > 0.5;
  const hasChange =
    Math.abs(combined.brightness) > 0.01 ||
    Math.abs(combined.contrast) > 0.01 ||
    Math.abs(combined.saturation) > 0.01 ||
    Math.abs(combined.vibrance) > 0.01 ||
    Math.abs(combined.warmth) > 0.01 ||
    combined.fade > 0.01 ||
    combined.clarity > 0.01 ||
    combined.vignette > 0.01 ||
    combined.monochrome > 0.01 ||
    Math.abs(combined.shadows ?? 0) > 0.01 ||
    Math.abs(combined.highlights ?? 0) > 0.01 ||
    combined.shadowTint.some((v) => Math.abs(v) > 0.001) ||
    combined.highlightTint.some((v) => Math.abs(v) > 0.001);

  if (!hasChange && !hasBlur) return;

  if (hasChange) {

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  const brightOffset = (combined.brightness / 100) * 68;
  const cVal = Math.max(-0.95, combined.contrast / 100);
  const contrastFactor = cVal >= 0 ? 1 + cVal * 1.1 : 1 + cVal * 0.72;
  const satFactor = Math.max(0, 1 + combined.saturation / 100);
  const vibranceAmt = combined.vibrance / 100;
  const warmthShift = (combined.warmth / 100) * 28;
  const fadeLift = (combined.fade / 100) * 32;
  const fadeScale = 1 - (combined.fade / 100) * 0.14;
  const mono = Math.max(0, Math.min(1, combined.monochrome));
  const shadowsAmt = ((combined.shadows ?? 0) / 100) * 48;
  const highlightsAmt = ((combined.highlights ?? 0) / 100) * 48;
  const [sr, sg, sb] = combined.shadowTint;
  const [hr, hg, hb] = combined.highlightTint;

  const hasTint =
    Math.abs(sr) > 0.001 ||
    Math.abs(sg) > 0.001 ||
    Math.abs(sb) > 0.001 ||
    Math.abs(hr) > 0.001 ||
    Math.abs(hg) > 0.001 ||
    Math.abs(hb) > 0.001;

  const vigStrength = (combined.vignette / 100) * 0.72;
  const halfW = width / 2;
  const halfH = height / 2;

  for (let y = 0; y < height; y++) {
    const ny = (y - halfH) / halfH;
    const ny2 = ny * ny;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      // 1. Brightness
      if (brightOffset !== 0) {
        r += brightOffset;
        g += brightOffset;
        b += brightOffset;
      }

      // 2. Warmth / Temperature
      if (warmthShift !== 0) {
        r += warmthShift;
        g += warmthShift * 0.18;
        b -= warmthShift * 0.92;
      }

      // 2b. Shadows & Highlights tonal shaping (key for Snapseed-style Dramatic)
      if (shadowsAmt !== 0 || highlightsAmt !== 0) {
        const lumN = Math.max(0, Math.min(1, (0.299 * r + 0.587 * g + 0.114 * b) / 255));
        const shadowMask = (1 - lumN) * (1 - lumN);
        const highlightMask = lumN * lumN;
        const delta = shadowsAmt * shadowMask + highlightsAmt * highlightMask;
        r += delta;
        g += delta;
        b += delta;
      }

      // 3. Contrast centered on mid-grey
      if (contrastFactor !== 1) {
        r = (r - 128) * contrastFactor + 128;
        g = (g - 128) * contrastFactor + 128;
        b = (b - 128) * contrastFactor + 128;
      }

      // 4. Matte fade (lifted shadows)
      if (fadeLift > 0) {
        r = r * fadeScale + fadeLift;
        g = g * fadeScale + fadeLift;
        b = b * fadeScale + fadeLift;
      }

      // 5. Split-tone shadow / highlight tint (Cinematic, Glee, Golden, Cool)
      if (hasTint) {
        const lum = Math.max(0, Math.min(1, (0.299 * r + 0.587 * g + 0.114 * b) / 255));
        const shadowW = (1 - lum) * (1 - lum);
        const highlightW = lum * lum;
        r += (sr * shadowW + hr * highlightW) * 255;
        g += (sg * shadowW + hg * highlightW) * 255;
        b += (sb * shadowW + hb * highlightW) * 255;
      }

      // 6. Saturation & Vibrance
      if (satFactor !== 1 || vibranceAmt !== 0) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        let boost = satFactor;
        if (vibranceAmt !== 0) {
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC > 0 ? (maxC - minC) / 255 : 0;
          boost += vibranceAmt * (1 - sat * 0.85);
        }
        boost = Math.max(0, boost);
        r = lum + (r - lum) * boost;
        g = lum + (g - lum) * boost;
        b = lum + (b - lum) * boost;
      }

      // 7. Monochrome mix
      if (mono > 0) {
        const grey = 0.299 * r + 0.587 * g + 0.114 * b;
        r = r * (1 - mono) + grey * mono;
        g = g * (1 - mono) + grey * mono;
        b = b * (1 - mono) + grey * mono;
      }

      // 8. Radial Vignette
      if (vigStrength > 0.001) {
        const nx = (x - halfW) / halfW;
        const distSq = nx * nx + ny2;
        if (distSq > 0.25) {
          const t = Math.min(1, (distSq - 0.25) / 1.55);
          const mult = 1 - vigStrength * t * t;
          r *= mult;
          g *= mult;
          b *= mult;
        }
      }

      data[idx] = clampByte(r);
      data[idx + 1] = clampByte(g);
      data[idx + 2] = clampByte(b);
    }
  }

  // 9. Clarity (midtone micro-contrast)
  if (combined.clarity > 0.5) {
    applyClarity(data, width, height, combined.clarity);
  }

  ctx.putImageData(imgData, 0, 0);
  }

  // 10. Optical Portrait Bokeh (composited after color grading so tones blend seamlessly)
  if (hasBlur) {
    applyPortraitBokeh(ctx, width, height, combined.backgroundBlur ?? 0, focusPoint, aiBackgroundMask);
  }
}

/**
 * Draws the source image with rotation, flip, and straighten applied onto a canvas.
 * If applyCrop is true, extracts only crop.rect.
 */
export function drawTransformedImage(
  canvas: HTMLCanvasElement,
  source: HTMLImageElement,
  crop: CropState,
  options: { applyCrop: boolean; maxDim?: number }
): void {
  const { width: rotW, height: rotH } = getRotatedDimensions(
    source.naturalWidth,
    source.naturalHeight,
    crop.rotateSteps
  );

  // Full transformed intermediate canvas (sized to maxDim or full native resolution)
  const cap = options.maxDim ?? 4096;
  const fullScale = Math.min(1, cap / Math.max(rotW, rotH));
  const stageW = Math.max(1, Math.round(rotW * fullScale));
  const stageH = Math.max(1, Math.round(rotH * fullScale));

  const temp = document.createElement('canvas');
  temp.width = stageW;
  temp.height = stageH;
  const tctx = temp.getContext('2d');
  if (!tctx) return;

  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';

  const straightenScale = getStraightenCoverScale(stageW, stageH, crop.straighten);
  const radQuarter = ((((crop.rotateSteps % 4) + 4) % 4) * Math.PI) / 2;
  const radFine = (crop.straighten * Math.PI) / 180;

  tctx.save();
  tctx.translate(stageW / 2, stageH / 2);
  tctx.rotate(radFine);
  tctx.scale(straightenScale, straightenScale);
  tctx.scale(crop.flipX ? -1 : 1, crop.flipY ? -1 : 1);
  tctx.rotate(radQuarter);

  const drawW = source.naturalWidth * fullScale;
  const drawH = source.naturalHeight * fullScale;
  tctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  tctx.restore();

  if (!options.applyCrop) {
    canvas.width = stageW;
    canvas.height = stageH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(temp, 0, 0);
    }
    return;
  }

  const sx = Math.max(0, Math.min(stageW - 1, Math.round(crop.rect.x * stageW)));
  const sy = Math.max(0, Math.min(stageH - 1, Math.round(crop.rect.y * stageH)));
  const sw = Math.max(1, Math.min(stageW - sx, Math.round(crop.rect.width * stageW)));
  const sh = Math.max(1, Math.min(stageH - sy, Math.round(crop.rect.height * stageH)));

  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(temp, sx, sy, sw, sh, 0, 0, sw, sh);
}

/**
 * Generates crisp data URL thumbnails for every filter in the list using the active photo.
 */
export function generateFilterThumbnails(
  source: HTMLImageElement,
  filters: FilterPreset[],
  size = 132
): Record<string, string> {
  const result: Record<string, string> = {};
  const natW = source.naturalWidth;
  const natH = source.naturalHeight;
  if (!natW || !natH) return result;

  // Center-crop square thumbnail base
  const side = Math.min(natW, natH);
  const sx = (natW - side) / 2;
  const sy = (natH - side) / 2;

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = size;
  baseCanvas.height = size;
  const bctx = baseCanvas.getContext('2d');
  if (!bctx) return result;
  bctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = size;
  workCanvas.height = size;
  const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wctx) return result;

  for (const preset of filters) {
    wctx.clearRect(0, 0, size, size);
    wctx.drawImage(baseCanvas, 0, 0);
    if (!preset.isOriginal) {
      applyColorPipeline(wctx, size, size, preset.recipe);
    }
    result[preset.id] = workCanvas.toDataURL('image/jpeg', 0.82);
  }

  return result;
}

/**
 * Renders the full-resolution edited canvas for download or sharing.
 */
export function renderExportCanvas(
  source: HTMLImageElement,
  crop: CropState,
  filter: FilterPreset | undefined,
  filterIntensity: number,
  adjustments: Adjustments,
  focusPoint?: FocusPoint,
  aiBackgroundMask?: HTMLCanvasElement | null
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  drawTransformedImage(canvas, source, crop, { applyCrop: true, maxDim: 8192 });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    const recipe = filter?.recipe ?? EMPTY_RECIPE;
    const combined = combineRecipe(recipe, filterIntensity, adjustments);
    applyColorPipeline(ctx, canvas.width, canvas.height, combined, focusPoint, aiBackgroundMask);
  }
  return canvas;
}

/**
 * Calculates resulting output dimensions for UI display.
 */
export function getOutputDimensions(
  naturalWidth: number,
  naturalHeight: number,
  crop: CropState
): { width: number; height: number } {
  const rotated = getRotatedDimensions(naturalWidth, naturalHeight, crop.rotateSteps);
  return {
    width: Math.max(1, Math.round(rotated.width * crop.rect.width)),
    height: Math.max(1, Math.round(rotated.height * crop.rect.height)),
  };
}
