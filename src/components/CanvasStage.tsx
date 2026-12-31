import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Columns2, ImagePlus, MoveHorizontal, Upload } from 'lucide-react';
import { Adjustments, CropRect, CropState, FilterPreset, FocusPoint, ToolTab } from '../types/editor';
import { DEFAULT_FOCUS_POINT, EMPTY_RECIPE } from '../data/defaultFilters';
import {
  applyColorPipeline,
  combineRecipe,
  drawTransformedImage,
  getRotatedDimensions,
} from '../utils/imageEngine';

interface CanvasStageProps {
  sourceImage: HTMLImageElement | null;
  activeFilter: FilterPreset | undefined;
  filterIntensity: number;
  adjustments: Adjustments;
  crop: CropState;
  focusPoint?: FocusPoint;
  aiBackgroundMask?: HTMLCanvasElement | null;
  activeTab: ToolTab;
  hasColorEdits: boolean;
  showOriginal: boolean;
  onHoldOriginalChange: (active: boolean) => void;
  onCropRectChange: (rect: CropRect) => void;
  onFocusPointChange?: (pt: FocusPoint) => void;
  onFileDrop: (file: File) => void;
  onQuickOpenUpload: () => void;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

const MIN_CROP_SIZE = 0.08;
const FAST_PREVIEW_MAX_DIM = 1120;
const HQ_PREVIEW_MAX_DIM = 2560;
const HQ_PREVIEW_DELAY_MS = 950;

function parseAspectRatio(
  option: CropState['aspectRatio'],
  stageAspect: number
): number | null {
  switch (option) {
    case 'free':
      return null;
    case 'original':
      return stageAspect;
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    case '3:4':
      return 3 / 4;
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    default:
      return null;
  }
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  sourceImage,
  activeFilter,
  filterIntensity,
  adjustments,
  crop,
  focusPoint,
  aiBackgroundMask,
  activeTab,
  hasColorEdits,
  showOriginal,
  onHoldOriginalChange,
  onCropRectChange,
  onFocusPointChange,
  onFileDrop,
  onQuickOpenUpload,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const editedCanvasRef = useRef<HTMLCanvasElement>(null);
  const baseBufferRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const hqTimerRef = useRef<number | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [stageBox, setStageBox] = useState({ width: 0, height: 0 });
  const [stageAspect, setStageAspect] = useState(4 / 3);
  // 0 = tucked cleanly at the left edge (100% edited image visible)
  const [splitPos, setSplitPos] = useState(0);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  // Incremented to replay the Xiaomi-style fading focus ring on tap or entering Portrait mode
  const [focusPulseKey, setFocusPulseKey] = useState(0);
  const [showFocusRing, setShowFocusRing] = useState(false);
  const focusTimerRef = useRef<number | null>(null);
  const splitDragMovedRef = useRef(false);
  const effectiveFocus = focusPoint ?? DEFAULT_FOCUS_POINT;
  const isBokehActive = Boolean(
    activeFilter && !activeFilter.isOriginal && (activeFilter.recipe.backgroundBlur ?? 0) > 0
  );
  const isManualFocusActive = isBokehActive && !aiBackgroundMask;
  const cropDragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startRect: CropRect;
    frameW: number;
    frameH: number;
  } | null>(null);

  const isCropView = activeTab === 'crop';

  // Reset split handle cleanly when all edits are cleared
  useEffect(() => {
    if (!hasColorEdits && splitPos !== 0) {
      setSplitPos(0);
    }
  }, [hasColorEdits, splitPos]);

  // Measure available canvas stage area so photos always fill maximum space cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const style = window.getComputedStyle(el);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const width = Math.max(0, el.clientWidth - padX);
      const height = Math.max(0, el.clientHeight - padY);
      setStageBox((prev) =>
        Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
          ? prev
          : { width, height }
      );
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const renderBaseAndEdited = useCallback(
    (maxDim: number, isHqPass = false) => {
      if (!sourceImage || !originalCanvasRef.current || !editedCanvasRef.current) return;

      const base = baseBufferRef.current ?? document.createElement('canvas');
      baseBufferRef.current = base;

      drawTransformedImage(base, sourceImage, crop, {
        applyCrop: !isCropView,
        maxDim,
      });

      const w = base.width;
      const h = base.height;

      const origCanvas = originalCanvasRef.current;
      const editCanvas = editedCanvasRef.current;

      if (origCanvas.width !== w || origCanvas.height !== h) {
        origCanvas.width = w;
        origCanvas.height = h;
      }
      if (editCanvas.width !== w || editCanvas.height !== h) {
        editCanvas.width = w;
        editCanvas.height = h;
      }

      const origCtx = origCanvas.getContext('2d');
      if (origCtx) {
        origCtx.clearRect(0, 0, w, h);
        origCtx.drawImage(base, 0, 0);
      }

      const editCtx = editCanvas.getContext('2d', { willReadFrequently: true });
      if (editCtx) {
        editCtx.clearRect(0, 0, w, h);
        editCtx.drawImage(base, 0, 0);
        const recipe = activeFilter?.recipe ?? EMPTY_RECIPE;
        const combined = combineRecipe(recipe, filterIntensity, adjustments);
        applyColorPipeline(editCtx, w, h, combined, effectiveFocus, aiBackgroundMask);
      }

      if (!isHqPass) {
        const rot = getRotatedDimensions(
          sourceImage.naturalWidth,
          sourceImage.naturalHeight,
          crop.rotateSteps
        );
        setStageAspect(rot.width / Math.max(1, rot.height));
        setCanvasSize({ width: w, height: h });
      }
    },
    [
      sourceImage,
      crop,
      isCropView,
      activeFilter,
      filterIntensity,
      adjustments,
      effectiveFocus,
      aiBackgroundMask,
    ]
  );

  // Flash focus ring briefly when user selects Portrait bokeh filter
  const triggerFocusPulse = useCallback(() => {
    if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    setShowFocusRing(true);
    setFocusPulseKey((k) => k + 1);
    focusTimerRef.current = window.setTimeout(() => {
      setShowFocusRing(false);
    }, 1400);
  }, []);

  useEffect(() => {
    if (isManualFocusActive && !isCropView && sourceImage) {
      triggerFocusPulse();
    } else {
      setShowFocusRing(false);
    }
    return () => {
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    };
  }, [isManualFocusActive, isCropView, sourceImage, triggerFocusPulse]);

  useEffect(() => {
    let cancelled = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (hqTimerRef.current) window.clearTimeout(hqTimerRef.current);

    // 1) Immediate fast preview for responsive sliders & filter switching
    rafRef.current = requestAnimationFrame(() => {
      if (!cancelled) renderBaseAndEdited(FAST_PREVIEW_MAX_DIM, false);
    });

    // 2) Settled high-quality preview after ~1s of idle time
    if (sourceImage) {
      const sourceMax = Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight);
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const displayMax = Math.max(stageBox.width, stageBox.height);
      const desiredHqDim = displayMax > 0 ? Math.ceil(displayMax * dpr) : 2048;
      const hqMaxDim = Math.min(
        sourceMax,
        Math.min(HQ_PREVIEW_MAX_DIM, Math.max(FAST_PREVIEW_MAX_DIM, desiredHqDim))
      );

      if (hqMaxDim > FAST_PREVIEW_MAX_DIM) {
        hqTimerRef.current = window.setTimeout(() => {
          rafRef.current = requestAnimationFrame(() => {
            if (!cancelled) renderBaseAndEdited(hqMaxDim, true);
          });
        }, HQ_PREVIEW_DELAY_MS);
      }
    }

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (hqTimerRef.current) window.clearTimeout(hqTimerRef.current);
    };
  }, [renderBaseAndEdited, sourceImage, stageBox.width, stageBox.height]);

  // Split divider pointer dragging
  useEffect(() => {
    if (!isDraggingSplit) return;

    const handleMove = (e: PointerEvent) => {
      const frame = frameRef.current;
      if (!frame) return;
      splitDragMovedRef.current = true;
      const bounds = frame.getBoundingClientRect();
      const rawPct = ((e.clientX - bounds.left) / Math.max(1, bounds.width)) * 100;
      if (rawPct <= 2) setSplitPos(0);
      else if (rawPct >= 98) setSplitPos(100);
      else setSplitPos(rawPct);
    };
    const handleUp = () => setIsDraggingSplit(false);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDraggingSplit]);

  // Crop drag handling
  const startCropDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const frame = frameRef.current;
    if (!frame) return;
    const bounds = frame.getBoundingClientRect();
    cropDragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...crop.rect },
      frameW: bounds.width,
      frameH: bounds.height,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      const drag = cropDragRef.current;
      if (!drag) return;
      const dx = (moveEvent.clientX - drag.startX) / Math.max(1, drag.frameW);
      const dy = (moveEvent.clientY - drag.startY) / Math.max(1, drag.frameH);
      const { x, y, width, height } = drag.startRect;
      const targetRatio = parseAspectRatio(crop.aspectRatio, stageAspect);

      if (drag.handle === 'move') {
        const nx = Math.max(0, Math.min(1 - width, x + dx));
        const ny = Math.max(0, Math.min(1 - height, y + dy));
        onCropRectChange({ x: nx, y: ny, width, height });
        return;
      }

      let left = x;
      let top = y;
      let right = x + width;
      let bottom = y + height;

      if (drag.handle.includes('w')) {
        left = Math.max(0, Math.min(right - MIN_CROP_SIZE, x + dx));
      }
      if (drag.handle.includes('e')) {
        right = Math.min(1, Math.max(left + MIN_CROP_SIZE, x + width + dx));
      }
      if (drag.handle.includes('n')) {
        top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, y + dy));
      }
      if (drag.handle.includes('s')) {
        bottom = Math.min(1, Math.max(top + MIN_CROP_SIZE, y + height + dy));
      }

      let nw = right - left;
      let nh = bottom - top;

      if (targetRatio !== null && drag.frameW > 0 && drag.frameH > 0) {
        const normRatio = targetRatio / stageAspect;
        const movingVertical = drag.handle === 'n' || drag.handle === 's';

        if (movingVertical) {
          nw = nh * normRatio;
          if (nw > 1) {
            nw = 1;
            nh = nw / normRatio;
          }
          const cx = (x + x + width) / 2;
          left = Math.max(0, Math.min(1 - nw, cx - nw / 2));
          right = left + nw;
          if (drag.handle === 'n') {
            top = bottom - nh;
            if (top < 0) {
              top = 0;
              bottom = nh;
            }
          } else {
            bottom = top + nh;
            if (bottom > 1) {
              bottom = 1;
              top = 1 - nh;
            }
          }
        } else {
          nh = nw / normRatio;
          if (nh > 1) {
            nh = 1;
            nw = nh * normRatio;
          }
          if (drag.handle.includes('w')) {
            left = right - nw;
            if (left < 0) {
              left = 0;
              nw = right;
              nh = nw / normRatio;
            }
          } else {
            right = left + nw;
            if (right > 1) {
              right = 1;
              nw = 1 - left;
              nh = nw / normRatio;
            }
          }
          if (drag.handle.includes('n')) {
            top = bottom - nh;
            if (top < 0) {
              top = 0;
              nh = bottom;
              nw = nh * normRatio;
              if (drag.handle.includes('w')) left = right - nw;
              else right = left + nw;
            }
          } else if (drag.handle.includes('s')) {
            bottom = top + nh;
            if (bottom > 1) {
              bottom = 1;
              nh = 1 - top;
              nw = nh * normRatio;
              if (drag.handle.includes('w')) left = right - nw;
              else right = left + nw;
            }
          } else {
            const cy = (y + y + height) / 2;
            top = Math.max(0, Math.min(1 - nh, cy - nh / 2));
            bottom = top + nh;
          }
        }
      }

      onCropRectChange({
        x: Math.max(0, left),
        y: Math.max(0, top),
        width: Math.max(MIN_CROP_SIZE, Math.min(1, right - left)),
        height: Math.max(MIN_CROP_SIZE, Math.min(1, bottom - top)),
      });
    };

    const handleUp = () => {
      cropDragRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // File drag & drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.currentTarget === e.target) setIsDragOver(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onFileDrop(file);
    }
  };

  const showOriginalFull = !isCropView && showOriginal;
  const showSplitHandle = !isCropView && !showOriginal && hasColorEdits;
  const isSplitOpen = showSplitHandle && splitPos > 0.5;

  // Keep the handle grabbable right inside the image bounds when tucked at 0% or 100%
  const handleLeftStyle = `clamp(20px, ${splitPos}%, calc(100% - 20px))`;

  // Exact pixel dimensions fitted inside containerRef preserving aspect ratio
  let fittedStyle: React.CSSProperties | undefined;
  let fittedWidth = 0;
  let fittedHeight = 0;
  if (canvasSize.width > 0 && canvasSize.height > 0 && stageBox.width > 0 && stageBox.height > 0) {
    const imgAspect = canvasSize.width / canvasSize.height;
    const boxAspect = stageBox.width / stageBox.height;
    if (imgAspect > boxAspect) {
      fittedWidth = stageBox.width;
      fittedHeight = stageBox.width / imgAspect;
    } else {
      fittedWidth = stageBox.height * imgAspect;
      fittedHeight = stageBox.height;
    }
    fittedStyle = {
      width: `${fittedWidth}px`,
      height: `${fittedHeight}px`,
    };
  } else if (canvasSize.width > 0 && canvasSize.height > 0) {
    fittedStyle = { aspectRatio: `${canvasSize.width} / ${canvasSize.height}` };
  }

  // Keep overlay controls tucked inside the photo itself unless the image is extremely tiny/cropped to a thin strip
  const controlsInsideFrame =
    fittedWidth === 0 || (fittedWidth >= 176 && fittedHeight >= 92);

  const stageControls =
    sourceImage && !isCropView ? (
      <>
        {/* Clear Open / Gallery button tucked at bottom-left */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onQuickOpenUpload();
          }}
          aria-label="Odpri fotografijo iz galerije"
          title="Odpri fotografijo iz galerije"
          className="absolute bottom-2.5 left-2.5 sm:bottom-3.5 sm:left-3.5 z-30 flex h-9 sm:h-10 items-center gap-1.5 rounded-full border border-zinc-300/80 bg-white/88 px-3 sm:px-3.5 text-xs font-medium text-zinc-800 shadow-md backdrop-blur-md hover:bg-white dark:border-zinc-700/80 dark:bg-[#19191E]/85 dark:text-zinc-100 dark:hover:bg-[#23232A] transition-all duration-150"
        >
          <ImagePlus className="h-[15px] w-[15px] sm:h-[16px] sm:w-[16px] text-[#E8722B]" strokeWidth={1.9} />
          <span>Odpri</span>
        </button>

        {/* Compact icon-only Hold-to-Compare button tucked at bottom-right */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onHoldOriginalChange(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onHoldOriginalChange(false);
          }}
          onPointerCancel={() => onHoldOriginalChange(false)}
          onPointerLeave={() => onHoldOriginalChange(false)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Drži za prikaz originala"
          title="Drži za prikaz originala"
          className={`absolute bottom-2.5 right-2.5 sm:bottom-3.5 sm:right-3.5 z-30 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full shadow-md backdrop-blur-md transition-all duration-150 select-none touch-none ${
            showOriginal
              ? 'bg-[#E8722B] text-white scale-95 ring-2 ring-[#E8722B]/40'
              : hasColorEdits
                ? 'border border-zinc-300/80 bg-white/88 text-zinc-800 hover:bg-white dark:border-zinc-700/80 dark:bg-[#19191E]/85 dark:text-zinc-100 dark:hover:bg-[#23232A]'
                : 'border border-zinc-200/70 bg-white/65 text-zinc-400 dark:border-zinc-800/70 dark:bg-[#16161A]/65 dark:text-zinc-500'
          }`}
        >
          <Columns2 className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" strokeWidth={1.9} />
        </button>
      </>
    ) : null;

  return (
    <div
      ref={containerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden p-1.5 sm:p-4 lg:p-6 select-none"
    >
      {!sourceImage ? (
        <button
          onClick={onQuickOpenUpload}
          className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 px-10 py-14 text-center transition-colors hover:border-[#E8722B] hover:bg-zinc-200/40 dark:hover:bg-zinc-900/60"
        >
          <Upload className="h-8 w-8 text-zinc-500 dark:text-zinc-400" strokeWidth={1.6} />
          <span className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Odpri fotografijo
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Izberi iz galerije ali povleci sliko sem
          </span>
        </button>
      ) : (
        <div
          ref={frameRef}
          onClick={(e) => {
            if (!isManualFocusActive || isCropView || showOriginal || !onFocusPointChange) return;
            const frame = frameRef.current;
            if (!frame) return;
            const bounds = frame.getBoundingClientRect();
            const nx = Math.max(0.05, Math.min(0.95, (e.clientX - bounds.left) / Math.max(1, bounds.width)));
            const ny = Math.max(0.05, Math.min(0.95, (e.clientY - bounds.top) / Math.max(1, bounds.height)));
            onFocusPointChange({ x: nx, y: ny });
            triggerFocusPulse();
          }}
          className={`relative overflow-hidden rounded-lg shadow-[0_14px_40px_rgba(0,0,0,0.18)] dark:shadow-[0_18px_50px_rgba(0,0,0,0.6)] ${
            isManualFocusActive && !isCropView && !showOriginal ? 'cursor-crosshair' : ''
          }`}
          style={fittedStyle}
        >
          {/* Edited output canvas */}
          <canvas
            ref={editedCanvasRef}
            className="block h-full w-full"
            style={{ opacity: showOriginalFull ? 0 : 1 }}
          />

          {/* Original canvas layer (full when holding compare icon, clipped during split drag) */}
          <canvas
            ref={originalCanvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{
              opacity: showOriginalFull || isSplitOpen ? 1 : 0,
              clipPath: isSplitOpen ? `inset(0 ${100 - splitPos}% 0 0)` : undefined,
            }}
          />

          {/* Xiaomi-style fading tap-to-focus ring for manual Portrait bokeh */}
          {showFocusRing && isManualFocusActive && !isCropView && !showOriginalFull && (
            <div
              key={focusPulseKey}
              className="focus-ring-fade pointer-events-none absolute z-20 h-16 w-16 rounded-full border-2 border-[#E8722B] shadow-[0_0_12px_rgba(0,0,0,0.45)]"
              style={{
                left: `${effectiveFocus.x * 100}%`,
                top: `${effectiveFocus.y * 100}%`,
              }}
            >
              <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#E8722B]" />
            </div>
          )}

          {/* Original label when holding the compare icon */}
          {showOriginalFull && (
            <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              Original
            </div>
          )}

          {/* Subtle Prej / Potem labels when dragging split divider */}
          {isSplitOpen && splitPos > 10 && (
            <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              Prej
            </div>
          )}
          {isSplitOpen && splitPos < 90 && (
            <div className="pointer-events-none absolute top-3 right-3 rounded-md bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              Potem
            </div>
          )}

          {/* On-image draggable Split Comparison Indicator */}
          {showSplitHandle && (
            <>
              {/* Hairline divider visible while split is pulled across the image */}
              {isSplitOpen && splitPos < 99.5 && (
                <div
                  className="pointer-events-none absolute inset-y-0 z-10 w-[1.5px] -translate-x-1/2 bg-white/95 shadow-[0_0_6px_rgba(0,0,0,0.6)]"
                  style={{ left: `${splitPos}%` }}
                />
              )}

              {/* Draggable handle grip (tap to toggle 0% ↔ 50%, or drag smoothly left/right) */}
              <button
                type="button"
                aria-label="Povleci levo ali desno za primerjavo prej in potem"
                title="Povleci levo/desno za primerjavo (klik za sredino)"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  splitDragMovedRef.current = false;
                  setIsDraggingSplit(true);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!splitDragMovedRef.current) {
                    setSplitPos((prev) => (prev > 5 ? 0 : 50));
                  }
                }}
                style={{ left: handleLeftStyle }}
                className={`absolute top-1/2 z-20 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full shadow-lg transition-all duration-150 touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8722B] ${
                  isSplitOpen || isDraggingSplit
                    ? 'bg-white text-zinc-900 ring-1 ring-black/15 scale-100 opacity-95'
                    : 'bg-black/45 text-white ring-1 ring-white/40 backdrop-blur-sm opacity-75 hover:opacity-100 hover:bg-white hover:text-zinc-900'
                }`}
              >
                <MoveHorizontal className="h-4 w-4" strokeWidth={2} />
              </button>
            </>
          )}

          {/* Interactive Crop Overlay */}
          {isCropView && (
            <div className="absolute inset-0 z-20 touch-none">
              <div
                className="pointer-events-none absolute bg-black/58"
                style={{ top: 0, left: 0, right: 0, height: `${crop.rect.y * 100}%` }}
              />
              <div
                className="pointer-events-none absolute bg-black/58"
                style={{
                  top: `${(crop.rect.y + crop.rect.height) * 100}%`,
                  left: 0,
                  right: 0,
                  bottom: 0,
                }}
              />
              <div
                className="pointer-events-none absolute bg-black/58"
                style={{
                  top: `${crop.rect.y * 100}%`,
                  height: `${crop.rect.height * 100}%`,
                  left: 0,
                  width: `${crop.rect.x * 100}%`,
                }}
              />
              <div
                className="pointer-events-none absolute bg-black/58"
                style={{
                  top: `${crop.rect.y * 100}%`,
                  height: `${crop.rect.height * 100}%`,
                  left: `${(crop.rect.x + crop.rect.width) * 100}%`,
                  right: 0,
                }}
              />

              <div
                className="absolute border border-white/90 cursor-move"
                style={{
                  left: `${crop.rect.x * 100}%`,
                  top: `${crop.rect.y * 100}%`,
                  width: `${crop.rect.width * 100}%`,
                  height: `${crop.rect.height * 100}%`,
                }}
                onPointerDown={(e) => startCropDrag('move', e)}
              >
                {/* Rule of thirds grid lines */}
                <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/35" />
                <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/35" />
                <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/35" />
                <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/35" />

                {/* Corner handles */}
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                  const posClass =
                    corner === 'nw'
                      ? '-top-3 -left-3 cursor-nwse-resize'
                      : corner === 'ne'
                        ? '-top-3 -right-3 cursor-nesw-resize'
                        : corner === 'sw'
                          ? '-bottom-3 -left-3 cursor-nesw-resize'
                          : '-bottom-3 -right-3 cursor-nwse-resize';

                  const barH =
                    corner === 'nw'
                      ? 'top-3 left-3 h-[3px] w-5'
                      : corner === 'ne'
                        ? 'top-3 right-3 h-[3px] w-5'
                        : corner === 'sw'
                          ? 'bottom-3 left-3 h-[3px] w-5'
                          : 'bottom-3 right-3 h-[3px] w-5';

                  const barV =
                    corner === 'nw'
                      ? 'top-3 left-3 w-[3px] h-5'
                      : corner === 'ne'
                        ? 'top-3 right-3 w-[3px] h-5'
                        : corner === 'sw'
                          ? 'bottom-3 left-3 w-[3px] h-5'
                          : 'bottom-3 right-3 w-[3px] h-5';

                  return (
                    <div
                      key={corner}
                      onPointerDown={(e) => startCropDrag(corner, e)}
                      className={`absolute h-10 w-10 ${posClass}`}
                    >
                      <span className={`absolute bg-white shadow ${barH}`} />
                      <span className={`absolute bg-white shadow ${barV}`} />
                    </div>
                  );
                })}

                {/* Side edge handles */}
                <div
                  onPointerDown={(e) => startCropDrag('n', e)}
                  className="absolute -top-2.5 left-1/2 h-6 w-12 -translate-x-1/2 cursor-ns-resize flex items-center justify-center"
                >
                  <span className="h-[3px] w-6 rounded-full bg-white/95 shadow" />
                </div>
                <div
                  onPointerDown={(e) => startCropDrag('s', e)}
                  className="absolute -bottom-2.5 left-1/2 h-6 w-12 -translate-x-1/2 cursor-ns-resize flex items-center justify-center"
                >
                  <span className="h-[3px] w-6 rounded-full bg-white/95 shadow" />
                </div>
                <div
                  onPointerDown={(e) => startCropDrag('w', e)}
                  className="absolute top-1/2 -left-2.5 h-12 w-6 -translate-y-1/2 cursor-ew-resize flex items-center justify-center"
                >
                  <span className="h-6 w-[3px] rounded-full bg-white/95 shadow" />
                </div>
                <div
                  onPointerDown={(e) => startCropDrag('e', e)}
                  className="absolute top-1/2 -right-2.5 h-12 w-6 -translate-y-1/2 cursor-ew-resize flex items-center justify-center"
                >
                  <span className="h-6 w-[3px] rounded-full bg-white/95 shadow" />
                </div>
              </div>
            </div>
          )}

          {/* Controls sit cleanly inside the photo corners */}
          {controlsInsideFrame && stageControls}
        </div>
      )}

      {/* Fallback outside the frame only for extremely tiny/thin cropped strips */}
      {!controlsInsideFrame && stageControls}

      {/* Drag & drop overlay */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#E8722B] bg-black/55 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-white">
            <Upload className="h-8 w-8 text-[#E8722B]" />
            <span className="text-sm font-semibold">Spusti fotografijo za urejanje</span>
          </div>
        </div>
      )}
    </div>
  );
};
