import { CropState } from '../types/editor';
import { getRotatedDimensions } from './imageEngine';

export interface AutoStraightenResult {
  /** Suggested rotation angle in degrees (-15 to +15) */
  angle: number;
  /** Relative confidence 0..1 */
  confidence: number;
}

/**
 * Estimates the horizon or dominant architectural tilt angle from image pixels
 * using Sobel edge gradients and a smoothed orientation histogram.
 * Runs fully on-device in ~25-60ms.
 */
export function detectHorizonAngle(
  source: HTMLImageElement,
  crop: Pick<CropState, 'rotateSteps' | 'flipX' | 'flipY'>
): AutoStraightenResult {
  const { width: rotW, height: rotH } = getRotatedDimensions(
    source.naturalWidth,
    source.naturalHeight,
    crop.rotateSteps
  );

  if (!rotW || !rotH) {
    return { angle: 0, confidence: 0 };
  }

  // Downscale for fast edge detection
  const maxDim = 320;
  const scale = Math.min(1, maxDim / Math.max(rotW, rotH));
  const w = Math.max(32, Math.round(rotW * scale));
  const h = Math.max(32, Math.round(rotH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { angle: 0, confidence: 0 };

  const radQuarter = ((((crop.rotateSteps % 4) + 4) % 4) * Math.PI) / 2;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(crop.flipX ? -1 : 1, crop.flipY ? -1 : 1);
  ctx.rotate(radQuarter);
  ctx.drawImage(
    source,
    (-source.naturalWidth * scale) / 2,
    (-source.naturalHeight * scale) / 2,
    source.naturalWidth * scale,
    source.naturalHeight * scale
  );
  ctx.restore();

  const img = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * img[idx] + 0.587 * img[idx + 1] + 0.114 * img[idx + 2];
  }

  // Histogram covering -18° to +18° at 0.25° resolution (145 bins)
  const minDeg = -18;
  const maxDeg = 18;
  const step = 0.25;
  const binCount = Math.round((maxDeg - minDeg) / step) + 1;
  const hist = new Float32Array(binCount);

  let totalWeight = 0;

  for (let y = 2; y < h - 2; y++) {
    // Slightly emphasize horizon band (middle 65% vertically)
    const ny = y / h;
    const bandWeight = ny > 0.12 && ny < 0.88 ? 1.25 : 0.7;

    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      const gx =
        -gray[i - w - 1] +
        gray[i - w + 1] -
        2 * gray[i - 1] +
        2 * gray[i + 1] -
        gray[i + w - 1] +
        gray[i + w + 1];
      const gy =
        -gray[i - w - 1] -
        2 * gray[i - w] -
        gray[i - w + 1] +
        gray[i + w - 1] +
        2 * gray[i + w] +
        gray[i + w + 1];

      const mag = Math.hypot(gx, gy);
      if (mag < 48) continue;

      // Edge line orientation perpendicular to gradient (gx, gy)
      const gradDeg = (Math.atan2(gy, gx) * 180) / Math.PI;
      // Fold angle around nearest horizontal (0° / ±180°) or vertical (±90°) axis
      let lineDeg = 0;
      let axisWeight = 0;

      // Near-horizontal line => gradient is near ±90°
      const absGrad = Math.abs(gradDeg);
      if (Math.abs(absGrad - 90) <= maxDeg) {
        // Positive gy with small positive gx means line slopes down-right, so straighten is negative
        lineDeg = gradDeg > 0 ? gradDeg - 90 : gradDeg + 90;
        axisWeight = 1.6; // Prioritize horizon / sea / waterline
      } else if (absGrad <= maxDeg || absGrad >= 180 - maxDeg) {
        // Near-vertical architectural line => gradient is near 0° or ±180°
        if (absGrad <= maxDeg) {
          lineDeg = gradDeg;
        } else {
          lineDeg = gradDeg > 0 ? gradDeg - 180 : gradDeg + 180;
        }
        axisWeight = 0.75;
      } else {
        continue;
      }

      if (lineDeg < minDeg || lineDeg > maxDeg) continue;
      const binF = (lineDeg - minDeg) / step;
      const bin = Math.round(binF);
      if (bin >= 0 && bin < binCount) {
        const wgt = mag * bandWeight * axisWeight;
        hist[bin] += wgt;
        totalWeight += wgt;
      }
    }
  }

  if (totalWeight <= 0) {
    return { angle: 0, confidence: 0 };
  }

  // Smooth histogram with a small [1, 2, 3, 2, 1] kernel
  const smooth = new Float32Array(binCount);
  const kernel = [1, 2, 3, 2, 1];
  for (let b = 0; b < binCount; b++) {
    let sum = 0;
    let norm = 0;
    for (let k = -2; k <= 2; k++) {
      const idx = b + k;
      if (idx >= 0 && idx < binCount) {
        sum += hist[idx] * kernel[k + 2];
        norm += kernel[k + 2];
      }
    }
    smooth[b] = sum / norm;
  }

  // Find peak bin
  let bestBin = Math.floor(binCount / 2);
  let bestVal = 0;
  let avgVal = 0;
  for (let b = 0; b < binCount; b++) {
    avgVal += smooth[b];
    if (smooth[b] > bestVal) {
      bestVal = smooth[b];
      bestBin = b;
    }
  }
  avgVal /= binCount;

  // Parabolic refinement around peak
  let refinedBin = bestBin;
  if (bestBin > 0 && bestBin < binCount - 1) {
    const l = smooth[bestBin - 1];
    const c = smooth[bestBin];
    const r = smooth[bestBin + 1];
    const denom = l - 2 * c + r;
    if (Math.abs(denom) > 1e-6) {
      refinedBin = bestBin + (0.5 * (l - r)) / denom;
    }
  }

  const peakDeg = minDeg + refinedBin * step;
  const ratio = avgVal > 0 ? bestVal / avgVal : 0;
  const confidence = Math.max(0, Math.min(1, (ratio - 1.5) / 5));

  // If peak is tiny or very weak confidence, snap cleanly to 0°
  if (confidence < 0.16) {
    return { angle: 0, confidence };
  }

  // Negate detected tilt to level the image, clamp to ±15°, round to 0.1°
  const correction = Math.max(-15, Math.min(15, -peakDeg));
  const rounded = Math.round(correction * 10) / 10;

  return {
    angle: Math.abs(rounded) < 0.2 ? 0 : rounded,
    confidence,
  };
}
