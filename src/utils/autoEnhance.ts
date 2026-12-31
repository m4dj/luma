import { Adjustments, CropState } from '../types/editor';
import { drawTransformedImage } from './imageEngine';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Computes studio-balanced one-tap adjustments directly on the device using
 * luminance percentiles, dynamic-range spread, neutral midtone white balance,
 * and average saturation. Works 100% offline in milliseconds.
 */
export function analyzeAutoStudio(
  source: HTMLImageElement,
  crop: CropState
): Adjustments {
  const probe = document.createElement('canvas');
  drawTransformedImage(probe, source, crop, { applyCrop: true, maxDim: 220 });

  const w = probe.width;
  const h = probe.height;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 8 || h < 8) {
    return {
      brightness: 0,
      contrast: 8,
      shadows: 14,
      highlights: -10,
      clarity: 14,
      saturation: 6,
      warmth: 0,
      vignette: 0,
    };
  }

  const { data } = ctx.getImageData(0, 0, w, h);
  const pixelCount = w * h;
  const hist = new Uint32Array(256);

  let neutralR = 0;
  let neutralG = 0;
  let neutralB = 0;
  let neutralCount = 0;
  let satSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    hist[lum]++;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    satSum += sat;

    // Collect near-neutral midtones for gentle auto white balance
    if (lum >= 68 && lum <= 212 && sat < 0.28) {
      neutralR += r;
      neutralG += g;
      neutralB += b;
      neutralCount++;
    }
  }

  const percentile = (pct: number): number => {
    const target = pixelCount * pct;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= target) return i;
    }
    return 255;
  };

  const p10 = percentile(0.1);
  const p50 = percentile(0.5);
  const p90 = percentile(0.9);
  const spread = p90 - p10;
  const meanSat = satSum / Math.max(1, pixelCount);

  // 1. Exposure / Brightness: gently guide dark/bright median toward balanced midtone
  const targetMedian = 122;
  const brightnessRaw = ((targetMedian - p50) / 128) * 32;
  const brightness = clamp(brightnessRaw, -18, 22);

  // 2. Shadow lift when dark areas are crushed
  const shadowsRaw = p10 < 58 ? ((58 - p10) / 58) * 38 : p10 > 85 ? -8 : 8;
  const shadows = clamp(shadowsRaw, -12, 38);

  // 3. Highlight recovery to rescue bright skies and clouds
  const highlightsRaw = p90 > 192 ? -((p90 - 192) / 63) * 42 : -6;
  const highlights = clamp(highlightsRaw, -42, 6);

  // 4. Dynamic-range contrast shaping
  const contrastRaw = spread < 155 ? ((165 - spread) / 165) * 26 : -4;
  const contrast = clamp(contrastRaw, -6, 22);

  // 5. Gentle auto white balance toward neutral midtones (prevents heavy yellow/blue casts)
  let warmth = 0;
  if (neutralCount > pixelCount * 0.04) {
    const avgR = neutralR / neutralCount;
    const avgB = neutralB / neutralCount;
    // If blue > red (cool shade cast), add warmth; if red > blue (strong tungsten cast), cool slightly
    const cast = (avgB - avgR) / 255;
    warmth = clamp(cast * 95, -16, 16);
  }

  // 6. Subtle saturation lift for flat images without pushing vivid photos neon
  const satRaw = meanSat < 0.34 ? ((0.38 - meanSat) / 0.38) * 22 : 2;
  const saturation = clamp(satRaw, 0, 18);

  // 7. Clean micro-contrast clarity boost
  const clarity = clamp(spread < 130 ? 20 : 14, 10, 22);

  return {
    brightness,
    contrast,
    shadows,
    highlights,
    clarity,
    saturation,
    warmth,
    vignette: 0,
  };
}
