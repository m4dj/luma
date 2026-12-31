import React, { useState } from 'react';
import {
  CircleDot,
  Contrast,
  Droplets,
  RotateCcw,
  Sun,
  SunDim,
  SunMedium,
  Thermometer,
  Triangle,
  Wand2,
} from 'lucide-react';
import { AdjustKey, Adjustments } from '../types/editor';

interface AdjustToolDef {
  key: AdjustKey;
  label: string;
  min: number;
  max: number;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}

const ADJUST_TOOLS: AdjustToolDef[] = [
  { key: 'brightness', label: 'Svetlost', min: -100, max: 100, icon: SunMedium },
  { key: 'contrast', label: 'Kontrast', min: -100, max: 100, icon: Contrast },
  { key: 'shadows', label: 'Sence', min: -100, max: 100, icon: SunDim },
  { key: 'highlights', label: 'Svetli deli', min: -100, max: 100, icon: Sun },
  { key: 'clarity', label: 'Ostrina', min: 0, max: 100, icon: Triangle },
  { key: 'saturation', label: 'Nasičenost', min: -100, max: 100, icon: Droplets },
  { key: 'warmth', label: 'Toplina', min: -100, max: 100, icon: Thermometer },
  { key: 'vignette', label: 'Vinjeta', min: 0, max: 100, icon: CircleDot },
];

interface AdjustPanelProps {
  adjustments: Adjustments;
  isAutoActive: boolean;
  onChange: (key: AdjustKey, value: number) => void;
  onAutoStudio: () => void;
  onResetAll: () => void;
}

function getSliderFillStyle(value: number, min: number, max: number): React.CSSProperties {
  if (min < 0) {
    const pct = ((value - min) / (max - min)) * 100;
    const start = Math.min(50, pct);
    const end = Math.max(50, pct);
    return {
      backgroundImage: `linear-gradient(to right, var(--slider-track) 0%, var(--slider-track) ${start}%, #E8722B ${start}%, #E8722B ${end}%, var(--slider-track) ${end}%, var(--slider-track) 100%)`,
      backgroundSize: '100% 3px',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    };
  }
  const pct = (value / max) * 100;
  return {
    backgroundImage: `linear-gradient(to right, #E8722B 0%, #E8722B ${pct}%, var(--slider-track) ${pct}%, var(--slider-track) 100%)`,
    backgroundSize: '100% 3px',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
  };
}

export const AdjustPanel: React.FC<AdjustPanelProps> = ({
  adjustments,
  isAutoActive,
  onChange,
  onAutoStudio,
  onResetAll,
}) => {
  const [activeKey, setActiveKey] = useState<AdjustKey>('brightness');
  const activeTool = ADJUST_TOOLS.find((t) => t.key === activeKey) ?? ADJUST_TOOLS[0];
  const hasAnyChange = ADJUST_TOOLS.some((t) => adjustments[t.key] !== 0);

  return (
    <div className="flex flex-col gap-3">
      {/* Mobile Xiaomi-style single focused slider + Auto Studio trigger + icon selector */}
      <div className="flex flex-col gap-2 lg:hidden">
        <div className="flex items-center justify-between gap-2 text-xs px-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-zinc-700 dark:text-zinc-200 truncate">
              {activeTool.label}
            </span>
            <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
              {adjustments[activeTool.key] > 0
                ? `+${adjustments[activeTool.key]}`
                : adjustments[activeTool.key]}
            </span>
            {adjustments[activeTool.key] !== 0 && (
              <button
                type="button"
                onClick={() => onChange(activeTool.key, 0)}
                className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
                title={`Ponastavi ${activeTool.label.toLowerCase()}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onAutoStudio}
            aria-pressed={isAutoActive}
            className={`flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold active:scale-[0.98] transition-all whitespace-nowrap ${
              isAutoActive
                ? 'bg-[#E8722B] text-white shadow-sm hover:bg-[#D4611D]'
                : 'bg-[#E8722B]/12 text-[#E8722B] hover:bg-[#E8722B]/20'
            }`}
            title={
              isAutoActive
                ? 'Izklopi AI in izniči prilagoditve'
                : 'Samodejno uravnovesi svetlobo, sence, kontrast in barve'
            }
          >
            <Wand2 className="h-3.5 w-3.5" strokeWidth={2} />
            AI
          </button>
        </div>

        <div className="relative flex items-center h-9">
          {activeTool.min < 0 && (
            <span className="pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-[1.5px] -translate-x-1/2 -translate-y-1/2 bg-zinc-400/70 dark:bg-zinc-500/70" />
          )}
          <input
            type="range"
            min={activeTool.min}
            max={activeTool.max}
            step={1}
            value={adjustments[activeTool.key]}
            onChange={(e) => onChange(activeTool.key, Number(e.target.value))}
            className="studio-slider relative z-10"
            style={getSliderFillStyle(adjustments[activeTool.key], activeTool.min, activeTool.max)}
            aria-label={activeTool.label}
          />
        </div>

        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pt-0.5 -mx-1 px-1">
          {ADJUST_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isSelected = tool.key === activeKey;
            const isModified = adjustments[tool.key] !== 0;

            return (
              <button
                key={tool.key}
                type="button"
                onClick={() => setActiveKey(tool.key)}
                className={`flex min-w-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl py-2 px-1.5 transition-colors ${
                  isSelected
                    ? 'bg-zinc-200/80 text-[#E8722B] dark:bg-zinc-800/90'
                    : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="relative">
                  <Icon className="h-[19px] w-[19px]" strokeWidth={isSelected ? 2 : 1.7} />
                  {isModified && (
                    <span className="absolute -right-1.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#E8722B]" />
                  )}
                </div>
                <span className="text-[10.5px] font-medium whitespace-nowrap">{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop full stacked inspector sliders with one-tap AI toggle */}
      <div className="hidden lg:flex flex-col gap-3.5">
        <button
          type="button"
          onClick={onAutoStudio}
          aria-pressed={isAutoActive}
          className={`flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold active:scale-[0.99] transition-all ${
            isAutoActive
              ? 'bg-[#E8722B] text-white shadow-sm hover:bg-[#D4611D]'
              : 'bg-[#E8722B]/12 text-[#E8722B] hover:bg-[#E8722B]/20'
          }`}
          title={
            isAutoActive
              ? 'Izklopi AI in izniči prilagoditve'
              : 'Samodejno uravnovesi svetlobo, sence, kontrast in barve (brez prenosa)'
          }
        >
          <Wand2 className="h-4 w-4" strokeWidth={2} />
          AI
        </button>

        {ADJUST_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const val = adjustments[tool.key];
          return (
            <div key={tool.key} className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
                  <Icon className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={1.8} />
                  {tool.label}
                </span>
                <button
                  type="button"
                  onClick={() => val !== 0 && onChange(tool.key, 0)}
                  className={`font-mono tabular-nums transition-colors ${
                    val !== 0
                      ? 'text-[#E8722B] hover:underline cursor-pointer'
                      : 'text-zinc-500 dark:text-zinc-400 cursor-default'
                  }`}
                  title={val !== 0 ? 'Klikni za ponastavitev' : undefined}
                >
                  {val > 0 ? `+${val}` : val}
                </button>
              </div>
              <div className="relative flex items-center h-7">
                {tool.min < 0 && (
                  <span className="pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-[1.5px] -translate-x-1/2 -translate-y-1/2 bg-zinc-400/70 dark:bg-zinc-500/70" />
                )}
                <input
                  type="range"
                  min={tool.min}
                  max={tool.max}
                  step={1}
                  value={val}
                  onChange={(e) => onChange(tool.key, Number(e.target.value))}
                  className="studio-slider relative z-10"
                  style={getSliderFillStyle(val, tool.min, tool.max)}
                  aria-label={tool.label}
                />
              </div>
            </div>
          );
        })}

        {hasAnyChange && (
          <button
            type="button"
            onClick={onResetAll}
            className="mt-1 flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-[#E8722B] hover:text-[#E8722B] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Ponastavi prilagoditve
          </button>
        )}
      </div>
    </div>
  );
};
