import React, { useCallback, useEffect, useRef } from 'react';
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
  previewFilterId?: string | null;
  filterIntensity: number;
  previewIntensity?: number | null;
  defaultIntensity: number;
  thumbnails: Record<string, string>;
  portraitAiStatus?: PortraitAiStatus;
  onRequestAiDownload?: () => void;
  onSelectFilter: (id: string) => void;
  onPreviewFilterChange?: (id: string | null) => void;
  onScrollSelectFilter?: (id: string) => void;
  onIntensityChange: (value: number) => void;
  onOpenManager: () => void;
}

const HOVER_PREVIEW_DELAY_MS = 180;
const SCROLL_PREVIEW_DELAY_MS = 170;

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  activeFilterId,
  previewFilterId = null,
  filterIntensity,
  previewIntensity = null,
  defaultIntensity,
  thumbnails,
  portraitAiStatus = 'idle',
  onRequestAiDownload,
  onSelectFilter,
  onPreviewFilterChange,
  onScrollSelectFilter,
  onIntensityChange,
  onOpenManager,
}) => {
  const visibleFilters = filters.filter((f) => f.enabled || f.isOriginal);
  const effectiveId = previewFilterId ?? activeFilterId;
  const isHoverPreview = Boolean(previewFilterId && previewFilterId !== activeFilterId);
  const activeFilter = filters.find((f) => f.id === effectiveId);
  const displayIntensity =
    isHoverPreview && typeof previewIntensity === 'number' ? previewIntensity : filterIntensity;
  const showIntensity = activeFilter && !activeFilter.isOriginal;
  const isBokehFilter = Boolean(showIntensity && (activeFilter.recipe.backgroundBlur ?? 0) > 0);
  const apertureLabel = isBokehFilter ? intensityToApertureLabel(displayIntensity) : null;

  const stripRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const hoverTimerRef = useRef<number | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const suppressScrollUntilRef = useRef(0);
  const hasMountedRef = useRef(false);
  const activeIdRef = useRef(activeFilterId);
  activeIdRef.current = activeFilterId;

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const clearScrollTimer = useCallback(() => {
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoverTimer();
      clearScrollTimer();
    };
  }, [clearHoverTimer, clearScrollTimer]);

  // Center the active filter cleanly in the mobile horizontal strip when selected via tap or initial load
  useEffect(() => {
    const strip = stripRef.current;
    const btn = itemRefs.current.get(activeFilterId);
    if (!strip || !btn) return;
    const isScrollable = strip.scrollWidth > strip.clientWidth + 4;
    if (!isScrollable) {
      hasMountedRef.current = true;
      return;
    }

    const behavior: ScrollBehavior = hasMountedRef.current ? 'smooth' : 'auto';
    suppressScrollUntilRef.current = Date.now() + (behavior === 'smooth' ? 520 : 120);
    btn.scrollIntoView({ behavior, inline: 'center', block: 'nearest' });
    hasMountedRef.current = true;
  }, [activeFilterId, visibleFilters.length]);

  const handleStripScroll = () => {
    const strip = stripRef.current;
    if (!strip || !onScrollSelectFilter) return;
    // Only auto-apply on horizontal scrollable strip (mobile/compact view)
    if (strip.scrollWidth <= strip.clientWidth + 4) return;
    if (Date.now() < suppressScrollUntilRef.current) return;

    clearScrollTimer();
    scrollTimerRef.current = window.setTimeout(() => {
      const container = stripRef.current;
      if (!container || Date.now() < suppressScrollUntilRef.current) return;
      const stripRect = container.getBoundingClientRect();
      const centerX = stripRect.left + stripRect.width / 2;

      let closestId: string | null = null;
      let closestDist = Infinity;

      for (const preset of visibleFilters) {
        const el = itemRefs.current.get(preset.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const itemCenterX = rect.left + rect.width / 2;
        const dist = Math.abs(itemCenterX - centerX);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = preset.id;
        }
      }

      if (closestId && closestDist < 58 && closestId !== activeIdRef.current) {
        onScrollSelectFilter(closestId);
      }
    }, SCROLL_PREVIEW_DELAY_MS);
  };

  const handleTilePointerEnter = (e: React.PointerEvent, id: string) => {
    // Only apply dwell hover-preview for mouse pointers (desktop)
    if (e.pointerType !== 'mouse' || !onPreviewFilterChange) return;
    clearHoverTimer();
    if (id === activeFilterId) {
      onPreviewFilterChange(null);
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      onPreviewFilterChange(id);
    }, HOVER_PREVIEW_DELAY_MS);
  };

  const handleGridPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !onPreviewFilterChange) return;
    clearHoverTimer();
    onPreviewFilterChange(null);
  };

  const handleTileClick = (id: string) => {
    clearHoverTimer();
    clearScrollTimer();
    onPreviewFilterChange?.(null);
    suppressScrollUntilRef.current = Date.now() + 520;
    onSelectFilter(id);
  };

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
                ? isHoverPreview
                  ? `Predogled · ${activeFilter.name}`
                  : isBokehFilter
                    ? portraitLabel
                    : `Jakost · ${activeFilter.name}`
                : isHoverPreview
                  ? 'Predogled · Original'
                  : 'Izberi filter za prilagoditev jakosti'}
            </span>
            {!isHoverPreview &&
              isBokehFilter &&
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
                      <span>{displayIntensity}%</span>
                    </>
                  ) : (
                    `${displayIntensity}%`
                  )}
                </span>
                {!isHoverPreview && filterIntensity !== defaultIntensity && (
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
            disabled={!showIntensity || isHoverPreview}
            value={showIntensity ? displayIntensity : 0}
            onChange={(e) => onIntensityChange(Number(e.target.value))}
            className={`studio-slider ${!showIntensity ? 'opacity-35 cursor-not-allowed' : ''}`}
            style={{
              backgroundImage: showIntensity
                ? `linear-gradient(to right, #E8722B 0%, #E8722B ${displayIntensity}%, var(--slider-track) ${displayIntensity}%, var(--slider-track) 100%)`
                : 'linear-gradient(to right, var(--slider-track) 0%, var(--slider-track) 100%)',
              backgroundSize: '100% 3px',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }}
            aria-label="Jakost filtra"
          />
        </div>
      </div>

      {/* Filter thumbnails: centered snap-scroll strip on mobile (auto-preview on pause), 3-col grid on desktop (hover-preview on pause) */}
      <div
        ref={stripRef}
        onScroll={handleStripScroll}
        onPointerLeave={handleGridPointerLeave}
        className="no-scrollbar flex gap-3 overflow-x-auto snap-x snap-mandatory py-1.5 px-[calc(50%-36px)] -mx-4 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-2.5 lg:overflow-x-visible lg:snap-none lg:p-1"
      >
        {visibleFilters.map((preset) => {
          const isActive = preset.id === activeFilterId;
          const isPreviewed = isHoverPreview && preset.id === previewFilterId;
          const thumb = thumbnails[preset.id];

          return (
            <button
              key={preset.id}
              ref={(el) => {
                if (el) itemRefs.current.set(preset.id, el);
                else itemRefs.current.delete(preset.id);
              }}
              type="button"
              onClick={() => handleTileClick(preset.id)}
              onPointerEnter={(e) => handleTilePointerEnter(e, preset.id)}
              className="group flex shrink-0 snap-center flex-col items-center gap-1.5 p-0.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8722B] rounded-xl"
            >
              <div
                className={`relative h-[68px] w-[68px] lg:h-auto lg:w-full lg:aspect-square overflow-hidden rounded-xl transition-all duration-150 ${
                  isActive
                    ? 'ring-2 ring-[#E8722B] ring-offset-2 ring-offset-[#FFFFFF] dark:ring-offset-[#151518]'
                    : isPreviewed
                      ? 'ring-2 ring-[#E8722B]/65 ring-offset-2 ring-offset-[#FFFFFF] dark:ring-offset-[#151518]'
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
                {(isActive || isPreviewed) && !preset.isOriginal && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1 pb-1 pt-3 text-[10px] font-mono tabular-nums text-white">
                    {isPreviewed ? `${displayIntensity}%` : `${filterIntensity}%`}
                  </div>
                )}
              </div>
              <span
                className={`max-w-[72px] lg:max-w-full truncate text-[11px] leading-tight transition-colors ${
                  isActive
                    ? 'font-semibold text-[#E8722B]'
                    : isPreviewed
                      ? 'font-semibold text-[#E8722B]/85'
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
          onPointerEnter={(e) => {
            if (e.pointerType !== 'mouse' || !onPreviewFilterChange) return;
            clearHoverTimer();
            onPreviewFilterChange(null);
          }}
          className="group flex shrink-0 snap-center flex-col items-center gap-1.5 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8722B] rounded-xl"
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
