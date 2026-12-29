import React from 'react';
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, ScanLine } from 'lucide-react';
import { AspectRatioOption, CropState } from '../types/editor';

interface CropPanelProps {
  crop: CropState;
  onStraightenChange: (deg: number) => void;
  onAutoStraighten: () => void;
  onAspectChange: (ratio: AspectRatioOption) => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onFlipX: () => void;
  onFlipY: () => void;
  onResetCrop: () => void;
}

const ASPECT_OPTIONS: { id: AspectRatioOption; label: string }[] = [
  { id: 'free', label: 'Prosto' },
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: '3:4', label: '3:4' },
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
];

export const CropPanel: React.FC<CropPanelProps> = ({
  crop,
  onStraightenChange,
  onAutoStraighten,
  onAspectChange,
  onRotateLeft,
  onRotateRight,
  onFlipX,
  onFlipY,
  onResetCrop,
}) => {
  const isModified =
    crop.straighten !== 0 ||
    crop.rotateSteps !== 0 ||
    crop.flipX ||
    crop.flipY ||
    crop.rect.x > 0.002 ||
    crop.rect.y > 0.002 ||
    crop.rect.width < 0.998 ||
    crop.rect.height < 0.998;

  const pct = ((crop.straighten + 45) / 90) * 100;
  const fillStart = Math.min(50, pct);
  const fillEnd = Math.max(50, pct);

  // Visual tick array for Xiaomi-style straighten ruler
  const ticks = Array.from({ length: 19 }, (_, i) => -45 + i * 5);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Straighten Dial */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2 text-xs px-0.5">
          <div className="flex items-center gap-2">
            <span className="font-medium text-zinc-700 dark:text-zinc-200">Poravnava</span>
            <button
              type="button"
              onClick={onAutoStraighten}
              className="flex h-7 items-center gap-1 rounded-lg bg-[#E8722B]/12 px-2 text-[11px] font-semibold text-[#E8722B] hover:bg-[#E8722B]/20 transition-colors whitespace-nowrap"
              title="Samodejno poravnaj obzorje ali navpične linije"
            >
              <ScanLine className="h-3.5 w-3.5" strokeWidth={2} />
              Avto
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStraightenChange(0)}
              className={`font-mono tabular-nums rounded-md px-1.5 py-0.5 transition-colors ${
                crop.straighten !== 0
                  ? 'text-[#E8722B] hover:bg-[#E8722B]/10 cursor-pointer'
                  : 'text-zinc-900 dark:text-zinc-100 cursor-default'
              }`}
              title="Klikni za ponastavitev na 0.0°"
            >
              {crop.straighten > 0 ? `+${crop.straighten.toFixed(1)}°` : `${crop.straighten.toFixed(1)}°`}
            </button>
            {crop.straighten !== 0 && (
              <button
                type="button"
                onClick={() => onStraightenChange(0)}
                className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
                title="Ponastavi poravnavo na 0.0°"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Ruler ticks (center 0.0° clickable to snap straight back to 0.0°) + interactive slider */}
        <div className="relative flex flex-col justify-center py-1">
          <div className="relative flex items-end justify-between px-[11px] pb-0.5">
            {ticks.map((deg) => {
              const isCenter = deg === 0;
              const isMajor = deg % 15 === 0;

              if (isCenter) {
                return (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => onStraightenChange(0)}
                    title="Klikni sredino za 0.0°"
                    aria-label="Postavi poravnavo na 0.0 stopinj"
                    className="group relative flex h-5 w-6 -mx-3 items-end justify-center cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`w-[2px] rounded-full transition-all ${
                        crop.straighten === 0
                          ? 'h-4 bg-[#E8722B]'
                          : 'h-3.5 bg-[#E8722B]/75 group-hover:h-4 group-hover:bg-[#E8722B]'
                      }`}
                    />
                  </button>
                );
              }

              return (
                <span
                  key={deg}
                  className={`pointer-events-none w-[1.5px] rounded-full ${
                    isMajor
                      ? 'h-2.5 bg-zinc-400 dark:bg-zinc-500'
                      : 'h-1.5 bg-zinc-300 dark:bg-zinc-700'
                  }`}
                />
              );
            })}
          </div>
          <input
            type="range"
            min={-45}
            max={45}
            step={0.1}
            value={crop.straighten}
            onChange={(e) => onStraightenChange(Number(e.target.value))}
            onDoubleClick={() => onStraightenChange(0)}
            className="studio-slider"
            style={{
              backgroundImage: `linear-gradient(to right, var(--slider-track) 0%, var(--slider-track) ${fillStart}%, #E8722B ${fillStart}%, #E8722B ${fillEnd}%, var(--slider-track) ${fillEnd}%, var(--slider-track) 100%)`,
              backgroundSize: '100% 3px',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }}
            aria-label="Poravnava fotografije"
          />
          <div className="flex items-center justify-between px-1 -mt-1 text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
            <span>-45°</span>
            <button
              type="button"
              onClick={() => onStraightenChange(0)}
              className="rounded px-1.5 py-0.5 text-zinc-500 hover:text-[#E8722B] dark:text-zinc-400 dark:hover:text-[#E8722B] transition-colors"
              title="Klikni za 0.0°"
            >
              0.0°
            </button>
            <span>+45°</span>
          </div>
        </div>
      </div>

      {/* Aspect ratio selector */}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 px-0.5">
          Razmerje obrezovanja
        </span>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-x-visible">
          {ASPECT_OPTIONS.map((opt) => {
            const active = crop.aspectRatio === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onAspectChange(opt.id)}
                className={`h-9 shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E8722B] text-white'
                    : 'bg-zinc-200/75 text-zinc-700 hover:bg-zinc-300/75 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rotate / Flip / Reset row */}
      <div className="grid grid-cols-5 gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onRotateLeft}
          className="flex h-11 flex-col items-center justify-center rounded-xl bg-zinc-200/70 text-zinc-700 hover:bg-zinc-300/80 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 transition-colors"
          title="Obrni levo 90°"
        >
          <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onRotateRight}
          className="flex h-11 flex-col items-center justify-center rounded-xl bg-zinc-200/70 text-zinc-700 hover:bg-zinc-300/80 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 transition-colors"
          title="Obrni desno 90°"
        >
          <RotateCw className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onFlipX}
          className={`flex h-11 flex-col items-center justify-center rounded-xl transition-colors ${
            crop.flipX
              ? 'bg-[#E8722B]/15 text-[#E8722B] ring-1 ring-[#E8722B]/40'
              : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-300/80 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'
          }`}
          title="Zrcali vodoravno"
        >
          <FlipHorizontal2 className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onFlipY}
          className={`flex h-11 flex-col items-center justify-center rounded-xl transition-colors ${
            crop.flipY
              ? 'bg-[#E8722B]/15 text-[#E8722B] ring-1 ring-[#E8722B]/40'
              : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-300/80 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'
          }`}
          title="Zrcali navpično"
        >
          <FlipVertical2 className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          disabled={!isModified}
          onClick={onResetCrop}
          className={`flex h-11 items-center justify-center rounded-xl text-[11px] font-medium transition-colors ${
            isModified
              ? 'bg-zinc-200/70 text-zinc-800 hover:text-[#E8722B] dark:bg-zinc-800 dark:text-zinc-200 dark:hover:text-[#E8722B]'
              : 'bg-zinc-200/35 text-zinc-400 dark:bg-zinc-800/40 dark:text-zinc-600 cursor-not-allowed'
          }`}
          title="Ponastavi obrezovanje in poravnavo"
        >
          Ponast.
        </button>
      </div>
    </div>
  );
};
