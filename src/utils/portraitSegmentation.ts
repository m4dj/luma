import type { ImageSegmenter } from '@mediapipe/tasks-vision';

const WASM_CDN_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

const MODEL_READY_KEY = 'luma_ai_portrait_model_ready_v1';

let segmenterPromise: Promise<ImageSegmenter> | null = null;
let segmenterInstance: ImageSegmenter | null = null;

/** True when the user previously approved and successfully downloaded the AI model. */
export function hasApprovedPortraitModel(): boolean {
  try {
    return localStorage.getItem(MODEL_READY_KEY) === '1';
  } catch {
    return false;
  }
}

export function isPortraitModelLoaded(): boolean {
  return segmenterInstance !== null;
}

/**
 * Lazily downloads and initializes the MediaPipe ImageSegmenter (GPU with CPU fallback).
 * Only called after explicit user consent (or if already approved previously).
 */
export async function loadPortraitSegmenter(): Promise<ImageSegmenter> {
  if (segmenterInstance) return segmenterInstance;
  if (segmenterPromise) return segmenterPromise;

  segmenterPromise = (async () => {
    const { FilesetResolver, ImageSegmenter: SegmenterClass } = await import(
      '@mediapipe/tasks-vision'
    );
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN_URL);

    let instance: ImageSegmenter;
    try {
      instance = await SegmenterClass.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch {
      // Fallback to CPU delegate when WebGL/GPU delegate is unavailable on device
      instance = await SegmenterClass.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    }

    segmenterInstance = instance;
    try {
      localStorage.setItem(MODEL_READY_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    return instance;
  })().catch((err) => {
    segmenterPromise = null;
    throw err;
  });

  return segmenterPromise;
}

export interface PersonMaskResult {
  /** Feathered alpha canvas where opaque (alpha=1) = background to blur, transparent (alpha=0) = sharp person */
  backgroundMask: HTMLCanvasElement;
  personCoverage: number;
}

/**
 * Runs on-device person segmentation on a transformed canvas (base image).
 * Returns a softly feathered background-blur alpha mask when a person is confidently detected,
 * or null if no clear person silhouette is present in the frame.
 */
export async function computeBackgroundBlurMask(
  baseCanvas: HTMLCanvasElement
): Promise<PersonMaskResult | null> {
  const segmenter = await loadPortraitSegmenter();

  // Feed a moderately sized copy (<= 640px) for fast inference on phones
  const srcW = baseCanvas.width;
  const srcH = baseCanvas.height;
  if (srcW < 16 || srcH < 16) return null;

  const inferMax = 512;
  const scale = Math.min(1, inferMax / Math.max(srcW, srcH));
  const iw = Math.max(16, Math.round(srcW * scale));
  const ih = Math.max(16, Math.round(srcH * scale));

  const inferCanvas = document.createElement('canvas');
  inferCanvas.width = iw;
  inferCanvas.height = ih;
  const ictx = inferCanvas.getContext('2d');
  if (!ictx) return null;
  ictx.imageSmoothingEnabled = true;
  ictx.imageSmoothingQuality = 'high';
  ictx.drawImage(baseCanvas, 0, 0, srcW, srcH, 0, 0, iw, ih);

  const result = segmenter.segment(inferCanvas);
  try {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) return null;

    const labels = segmenter.getLabels?.() ?? [];
    let bgIndex = -1;
    let personIndex = -1;

    if (labels.length > 0) {
      labels.forEach((lbl, idx) => {
        const lower = lbl.toLowerCase();
        if (lower.includes('background') && bgIndex === -1) bgIndex = idx;
        if ((lower.includes('person') || lower.includes('selfie')) && personIndex === -1) {
          personIndex = idx;
        }
      });
    }

    const maskObj =
      bgIndex >= 0 && bgIndex < masks.length
        ? masks[bgIndex]
        : personIndex >= 0 && personIndex < masks.length
          ? masks[personIndex]
          : masks.length >= 2
            ? masks[0] // MediaPipe standard: index 0 = background, index 1 = person
            : masks[0];

    const isBackgroundProb =
      bgIndex >= 0 || (personIndex === -1 && masks.length >= 2);

    const floats = maskObj.getAsFloat32Array();
    const mw = maskObj.width;
    const mh = maskObj.height;
    if (!floats || floats.length !== mw * mh) return null;

    // Build raw alpha mask (alpha=255 -> background blur, alpha=0 -> sharp person)
    const rawMask = document.createElement('canvas');
    rawMask.width = mw;
    rawMask.height = mh;
    const rctx = rawMask.getContext('2d');
    if (!rctx) return null;

    const imgData = rctx.createImageData(mw, mh);
    const out = imgData.data;
    let personPixels = 0;

    for (let i = 0; i < floats.length; i++) {
      const p = floats[i];
      const bgProb = isBackgroundProb ? p : 1 - p;
      const personProb = 1 - bgProb;
      if (personProb > 0.5) personPixels++;

      // Smooth S-curve transition for natural hair & shoulder blending without hard cutout edges
      const t = Math.max(0, Math.min(1, (bgProb - 0.34) / 0.34));
      const smoothBg = t * t * (3 - 2 * t);

      const idx = i * 4;
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = Math.round(smoothBg * 255);
    }

    const personCoverage = personPixels / Math.max(1, floats.length);
    // Reject masks where there's essentially no person or the entire frame was misclassified as person
    if (personCoverage < 0.035 || personCoverage > 0.94) {
      return null;
    }

    rctx.putImageData(imgData, 0, 0);

    // Feather the mask gently so transitions around hair/clothing look optical and silky
    const feathered = document.createElement('canvas');
    feathered.width = mw;
    feathered.height = mh;
    const fctx = feathered.getContext('2d');
    if (!fctx) return { backgroundMask: rawMask, personCoverage };

    fctx.imageSmoothingEnabled = true;
    fctx.imageSmoothingQuality = 'high';
    if (typeof fctx.filter === 'string') {
      fctx.filter = `blur(${Math.max(1.2, Math.max(mw, mh) * 0.008).toFixed(1)}px)`;
      fctx.drawImage(rawMask, 0, 0);
      fctx.filter = 'none';
    } else {
      fctx.drawImage(rawMask, 0, 0);
    }

    return { backgroundMask: feathered, personCoverage };
  } finally {
    result.close();
  }
}
