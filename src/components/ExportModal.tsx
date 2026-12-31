import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { Adjustments, CropState, FilterPreset, FocusPoint } from '../types/editor';
import { getOutputDimensions, renderExportCanvas } from '../utils/imageEngine';
import { ExifMetadata, injectExifIntoJpegBlob } from '../utils/exif';

type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp';

interface ExportModalProps {
  isOpen: boolean;
  fileName: string;
  sourceImage: HTMLImageElement | null;
  sourceExif: ExifMetadata | null;
  activeFilter: FilterPreset | undefined;
  filterIntensity: number;
  adjustments: Adjustments;
  crop: CropState;
  focusPoint?: FocusPoint;
  aiBackgroundMask?: HTMLCanvasElement | null;
  onClose: () => void;
}

const FORMAT_OPTIONS: { id: ExportFormat; label: string; ext: string }[] = [
  { id: 'image/jpeg', label: 'JPG', ext: 'jpg' },
  { id: 'image/png', label: 'PNG', ext: 'png' },
  { id: 'image/webp', label: 'WEBP', ext: 'webp' },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  fileName,
  sourceImage,
  sourceExif,
  activeFilter,
  filterIntensity,
  adjustments,
  crop,
  focusPoint,
  aiBackgroundMask,
  onClose,
}) => {
  const [format, setFormat] = useState<ExportFormat>('image/jpeg');
  const [quality, setQuality] = useState(92);
  const [preserveExif, setPreserveExif] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [estimatedSize, setEstimatedSize] = useState<number | null>(null);
  const [isMeasuring, setIsMeasuring] = useState(false);

  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const readyBlobRef = useRef<{ key: string; blob: Blob } | null>(null);

  const dims = useMemo(() => {
    if (!sourceImage) return { width: 0, height: 0 };
    return getOutputDimensions(sourceImage.naturalWidth, sourceImage.naturalHeight, crop);
  }, [sourceImage, crop]);

  // Release cached full-res canvas whenever modal closes or source/edits change
  useEffect(() => {
    if (!isOpen) {
      exportCanvasRef.current = null;
      readyBlobRef.current = null;
      setEstimatedSize(null);
      setIsMeasuring(false);
    }
  }, [isOpen]);

  useEffect(() => {
    exportCanvasRef.current = null;
    readyBlobRef.current = null;
  }, [sourceImage, activeFilter, filterIntensity, adjustments, crop, focusPoint, aiBackgroundMask]);

  const blobKey = `${format}:${format === 'image/png' ? 'lossless' : quality}:${
    format === 'image/jpeg' && preserveExif && sourceExif ? 'exif' : 'noexif'
  }:${aiBackgroundMask ? 'ai' : 'manual'}`;

  const getOrRenderCanvas = (): HTMLCanvasElement | null => {
    if (!sourceImage) return null;
    if (!exportCanvasRef.current) {
      exportCanvasRef.current = renderExportCanvas(
        sourceImage,
        crop,
        activeFilter,
        filterIntensity,
        adjustments,
        focusPoint,
        aiBackgroundMask
      );
    }
    return exportCanvasRef.current;
  };

  const encodeBlob = async (key: string): Promise<Blob | null> => {
    if (readyBlobRef.current && readyBlobRef.current.key === key) {
      return readyBlobRef.current.blob;
    }
    const canvas = getOrRenderCanvas();
    if (!canvas) return null;

    const rawBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob),
        format,
        format === 'image/png' ? undefined : quality / 100
      );
    });
    if (!rawBlob) return null;

    const finalBlob =
      format === 'image/jpeg' && preserveExif && sourceExif
        ? await injectExifIntoJpegBlob(rawBlob, sourceExif)
        : rawBlob;

    readyBlobRef.current = { key, blob: finalBlob };
    return finalBlob;
  };

  // Compute exact output file size after a short debounce whenever export settings change
  useEffect(() => {
    if (!isOpen || !sourceImage) return;
    let cancelled = false;
    setIsMeasuring(true);

    const timer = window.setTimeout(async () => {
      try {
        const blob = await encodeBlob(blobKey);
        if (!cancelled) {
          setEstimatedSize(blob ? blob.size : null);
          setIsMeasuring(false);
        }
      } catch {
        if (!cancelled) {
          setEstimatedSize(null);
          setIsMeasuring(false);
        }
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    sourceImage,
    blobKey,
    activeFilter,
    filterIntensity,
    adjustments,
    crop,
    focusPoint,
    aiBackgroundMask,
  ]);

  if (!isOpen || !sourceImage) return null;

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  const currentExt = FORMAT_OPTIONS.find((f) => f.id === format)?.ext ?? 'jpg';
  const baseName = fileName.replace(/\.[^/.]+$/, '').trim() || 'fotografija';
  const outputFileName = `${baseName}-luma.${currentExt}`;

  const handleDownload = async () => {
    setIsExporting(true);
    try {
      const blob = await encodeBlob(blobKey);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = outputFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    setIsExporting(true);
    try {
      const blob = await encodeBlob(blobKey);
      if (!blob) return;
      const file = new File([blob], outputFileName, { type: format });
      if (canShareFiles && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Luma by m4dj',
        });
        onClose();
      }
    } catch {
      // User cancelled share sheet
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Shrani fotografijo"
    >
      <div
        className="w-full overflow-hidden rounded-t-3xl border border-zinc-200/80 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#16161A] dark:text-zinc-100 sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Izvozi fotografijo</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              {dims.width} × {dims.height} px
              {estimatedSize !== null
                ? ` · ${formatFileSize(estimatedSize)}`
                : isMeasuring
                  ? ' · …'
                  : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Zapri"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-5 p-5">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Format</span>
            <div className="grid grid-cols-3 gap-2">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormat(opt.id)}
                  className={`h-11 rounded-xl text-sm font-medium transition-colors ${
                    format === opt.id
                      ? 'bg-[#E8722B] text-white'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {format === 'image/png' ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Najvišja kakovost brez izgube detajlov (večja datoteka).
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-600 dark:text-zinc-300">Kakovost</span>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {quality}%
                </span>
              </div>
              <input
                type="range"
                min={55}
                max={100}
                step={1}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="studio-slider"
                style={{
                  backgroundImage: `linear-gradient(to right, #E8722B 0%, #E8722B ${((quality - 55) / 45) * 100}%, var(--slider-track) ${((quality - 55) / 45) * 100}%, var(--slider-track) 100%)`,
                  backgroundSize: '100% 3px',
                  backgroundPosition: 'center',
                  backgroundRepeat: 'no-repeat',
                }}
              />
            </div>
          )}

          {format === 'image/jpeg' && sourceExif && (
            <label className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 px-3.5 py-2.5 text-xs cursor-pointer dark:border-zinc-800">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {sourceExif.hasGps
                  ? 'Ohrani lokacijo in podatke (EXIF)'
                  : 'Ohrani datum in podatke (EXIF)'}
              </span>
              <input
                type="checkbox"
                checked={preserveExif}
                onChange={(e) => setPreserveExif(e.target.checked)}
                className="h-4 w-4 accent-[#E8722B] cursor-pointer shrink-0"
              />
            </label>
          )}

          <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-100/80 px-3.5 py-2.5 text-xs dark:bg-zinc-900">
            <span className="text-zinc-500 dark:text-zinc-400 shrink-0">Datoteka</span>
            <span className="truncate max-w-[190px] font-mono text-zinc-800 dark:text-zinc-200">
              {outputFileName}
            </span>
          </div>

          <div className="flex gap-2.5 pt-1 pb-safe">
            {canShareFiles && (
              <button
                type="button"
                disabled={isExporting}
                onClick={handleShare}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-200 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors"
              >
                <Share2 className="h-4 w-4" />
                Deli
              </button>
            )}
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownload}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#E8722B] text-sm font-semibold text-white hover:bg-[#D4611D] disabled:opacity-50 transition-colors"
            >
              <Download className="h-4 w-4" />
              {isExporting ? 'Obdelujem…' : 'Prenesi'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
