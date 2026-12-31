import React from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { FilterPreset } from '../types/editor';
import { intensityToApertureLabel } from '../utils/imageEngine';

export type PortraitAiStatus =
  | 'idle'
  | 'needs-download'
  | 'loading'
  | 'ready'
  | 'no-person'
  | 'error';

interface FilterPanelProps {
  filters: FilterPreset[];
  activeFilterId: string;
  filterIntensity: number;
  defaultIntensity: number;
  thumbnails: Record<string, string>;
  portraitAiStatus?: PortraitAiStatus;
  onRequestAiDownload?: () => void;
  onSelectFilter: (id: string) => void;
  onIntensityChange: (value: number) => void;
  onOpenManager: () => void;
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  activeFilterId,
  filterIntensity,
  defaultIntensity,
  thumbnails,
  portraitAiStatus = 'idle',
  onRequestAiDownload,
  onSelectFilter,
  onIntensityChange,
  onOpenManager,
}) => {
  const visibleFilters = filters.filter((f) => f.enabled || f.isOriginal);
  const activeFilter = filters.find((f) => f.id === activeFilterId);
  const showIntensity = activeFilter && !activeFilter.isOriginal;
  const isBokehFilter = Boolean(showIntensity && (activeFilter.recipe.backgroundBlur ?? 0) > 0);
  const apertureLabel = isBokehFilter ? intensityToApertureLabel(filterIntensity) : null;

  const portraitLabel =
    portraitAiStatus === 'loading'
      ? 'AI zaznava osebe …'
      : portraitAiStatus === 'ready'
        ? 'AI zaznava osebe'
        : portraitAiStatus === 'no-person'
          ? 'Oseba ni zaznana · ročni fokus'
          : 'Zaslonka · tapni za fokus';

  return (
    <div className="flex flex-col gap-3">
      {/* Intensity slider (Xiaomi Gallery style, shown when a filter is active) */}
      <div className="flex flex-col gap-1 px-0.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-zinc-600 dark:text-zinc-300 truncate">
              {showIntensity
                ? isBokehFilter
                  ? portraitLabel
                  : `Jakost · ${activeFilter.name}`
                : 'Izberi filter za prilagoditev jakosti'}
            </span>
            {isBokehFilter &&
              (portraitAiStatus === 'needs-download' || portraitAiStatus === 'error') &&
              onRequestAiDownload && (
                <button
                  type="button"
                  onClick={onRequestAiDownload}
                  className="shrink-0 rounded-md bg-[#E8722B]/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#E8722B] hover:bg-[#E8722B]/20 transition-colors whitespace-nowrap"
                  title="Prenesi brezplačen AI model (pribl. 2–3 MB) za natančno zaznavo osebe"
                >
                  AI
                </button>
              )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showIntensity ? (
              <>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {apertureLabel ? (
                    <>
                      <span className="font-semibold text-[#E8722B]">{apertureLabel}</span>
                      <span className="text-zinc-400 dark:text-zinc-500"> · </span>
                      <span>{filterIntensity}%</span>
                    </>
                  ) : (
                    `${filterIntensity}%`
                  )}
                </span>
                {filterIntensity !== defaultIntensity && (
                  <button
                    type="button"
                    onClick={() => onIntensityChange(defaultIntensity)}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800 transition-colors"
                    title={`Ponastavi jakost na ${defaultIntensity}%`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenManager}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#E8722B] hover:bg-[#E8722B]/10 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Upravljaj
              </button>
            )}
          </div>
        </div>

        <div className="relative flex items-center h-9">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!showIntensity}
            value={showIntensity ? filterIntensity : 0}
            onChange={(e) => onIntensityChange(Number(e.target.value))}
            className={`studio-slider ${!showIntensity ? 'opacity-35 cursor-not-allowed' : ''}`}
            style={{
              backgroundImage: showIntensity
                ? `linear-gradient(to right, #E8722B 0%, #E8722B ${filterIntensity}%, var(--slider-track) ${filterIntensity}%, var(--slider-track) 100%)`
                : 'linear-gradient(to right, var(--slider-track) 0%, var(--slider-track) 100%)',
              backgroundSize: '100% 3px',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }}
            aria-label="Jakost filtra"
          />
        </div>
      </div>

      {/* Filter thumbnails: horizontal swipe strip on mobile, crisp 3-col grid on desktop */}
      <div className="no-scrollbar flex gap-3 overflow-x-auto p-1.5 -mx-1.5 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-2.5 lg:overflow-x-visible lg:p-1">
        {visibleFilters.map((preset) => {
          const isActive = preset.id === activeFilterId;
          const thumb = thumbnails[preset.id];

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectFilter(preset.id)}
              className="group flex shrink-0 flex-col items-center gap-1.5 p-0.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8722B] rounded-xl"
            >
              <div
                className={`relative h-[68px] w-[68px] lg:h-auto lg:w-full lg:aspect-square overflow-hidden rounded-xl transition-all duration-150 ${
                  isActive
                    ? 'ring-2 ring-[#E8722B] ring-offset-2 ring-offset-[#FFFFFF] dark:ring-offset-[#151518]'
                    : 'ring-1 ring-black/10 dark:ring-white/10 group-hover:ring-zinc-400 dark:group-hover:ring-zinc-500'
                }`}
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt={preset.name}
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                ) : (
                  <div className="h-full w-full bg-zinc-200 dark:bg-zinc-800" />
                )}
                {isActive && !preset.isOriginal && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1 pb-1 pt-3 text-[10px] font-mono tabular-nums text-white">
                    {filterIntensity}%
                  </div>
                )}
              </div>
              <span
                className={`max-w-[72px] lg:max-w-full truncate text-[11px] leading-tight transition-colors ${
                  isActive
                    ? 'font-semibold text-[#E8722B]'
                    : 'font-medium text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {preset.name}
              </span>
            </button>
          );
        })}

        {/* Compact quick-manage tile */}
        <button
          type="button"
          onClick={onOpenManager}
          className="group flex shrink-0 flex-col items-center gap-1.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8722B] rounded-xl"
          title="Upravljaj filtre (vrstni red, prikaz, imena)"
        >
          <div className="flex h-[68px] w-[68px] lg:h-auto lg:w-full lg:aspect-square items-center justify-center rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 transition-colors group-hover:border-[#E8722B] group-hover:text-[#E8722B]">
            <SlidersHorizontal className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <span className="text-[11px] font-medium leading-tight text-zinc-500 dark:text-zinc-400 group-hover:text-[#E8722B] whitespace-nowrap">
            Uredi
          </span>
        </button>
      </div>
    </div>
  );
};
