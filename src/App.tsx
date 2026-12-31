/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture,
  Crop,
  Download,
  Redo2,
  RotateCcw,
  Settings,
  Sliders,
  Undo2,
} from 'lucide-react';
import {
  AdjustKey,
  AspectRatioOption,
  CropRect,
  EditState,
  FilterPreset,
  FocusPoint,
  LoadedImageInfo,
  SamplePhoto,
  ThemeMode,
  ToolTab,
} from './types/editor';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_CROP,
  DEFAULT_EDIT_STATE,
  DEFAULT_FILTERS,
  EMPTY_RECIPE,
  SAMPLE_PHOTOS,
  cloneEditState,
  cloneFilterPresets,
} from './data/defaultFilters';
import {
  loadStoredDefaultIntensity,
  loadStoredFilters,
  loadStoredTheme,
  saveStoredDefaultIntensity,
  saveStoredFilters,
  saveStoredTheme,
} from './utils/storage';
import {
  combineRecipe,
  drawTransformedImage,
  generateFilterThumbnails,
  getOutputDimensions,
  getRotatedDimensions,
} from './utils/imageEngine';
import { detectHorizonAngle } from './utils/autoStraighten';
import { analyzeAutoStudio } from './utils/autoEnhance';
import {
  computeBackgroundBlurMask,
  hasApprovedPortraitModel,
  isPortraitModelLoaded,
} from './utils/portraitSegmentation';
import { ExifMetadata, extractExifFromFile } from './utils/exif';
import { usePWAInstall } from './hooks/usePWAInstall';
import { CanvasStage } from './components/CanvasStage';
import { FilterPanel, PortraitAiStatus } from './components/FilterPanel';
import { AdjustPanel } from './components/AdjustPanel';
import { CropPanel } from './components/CropPanel';
import { FilterManagerModal } from './components/FilterManagerModal';
import { ExportModal } from './components/ExportModal';
import { SettingsModal } from './components/SettingsModal';
import { PWAInstallModal } from './components/PWAInstallModal';
import { AIModelModal } from './components/AIModelModal';
import { APP_VERSION } from './version';

const MAX_HISTORY = 24;

function computeAspectCropRect(
  ratioOption: AspectRatioOption,
  naturalWidth: number,
  naturalHeight: number,
  rotateSteps: number
): CropRect {
  if (ratioOption === 'free' || ratioOption === 'original') {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const rotated = getRotatedDimensions(naturalWidth, naturalHeight, rotateSteps);
  const stageAspect = rotated.width / Math.max(1, rotated.height);
  const targetMap: Record<Exclude<AspectRatioOption, 'free' | 'original'>, number> = {
    '1:1': 1,
    '4:3': 4 / 3,
    '3:4': 3 / 4,
    '16:9': 16 / 9,
    '9:16': 9 / 16,
  };
  const targetAspect = targetMap[ratioOption];

  if (targetAspect > stageAspect) {
    const height = Math.min(1, stageAspect / targetAspect);
    return { x: 0, y: (1 - height) / 2, width: 1, height };
  }
  const width = Math.min(1, targetAspect / stageAspect);
  return { x: (1 - width) / 2, y: 0, width, height: 1 };
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadStoredTheme());
  const [filters, setFilters] = useState<FilterPreset[]>(() => loadStoredFilters());
  const [defaultFilterIntensity, setDefaultFilterIntensity] = useState<number>(() =>
    loadStoredDefaultIntensity()
  );
  const [activeTab, setActiveTab] = useState<ToolTab>('filters');
  const [showOriginal, setShowOriginal] = useState(false);

  const [editState, setEditState] = useState<EditState>(() => cloneEditState(DEFAULT_EDIT_STATE));
  const [past, setPast] = useState<EditState[]>([]);
  const [future, setFuture] = useState<EditState[]>([]);

  const [imageInfo, setImageInfo] = useState<LoadedImageInfo>({
    name: 'alpsko-jezero.jpg',
    src: SAMPLE_PHOTOS[0].url,
    naturalWidth: 0,
    naturalHeight: 0,
    isSample: true,
  });
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [sourceExif, setSourceExif] = useState<ExifMetadata | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});

  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);
  const [isAiPromptOpen, setIsAiPromptOpen] = useState(false);
  const [aiMaskEntry, setAiMaskEntry] = useState<{ key: string; mask: HTMLCanvasElement } | null>(
    null
  );
  const [aiPortraitStatus, setAiPortraitStatus] = useState<PortraitAiStatus>('idle');
  const [isAutoStudioOn, setIsAutoStudioOn] = useState(false);
  const [previewFilterId, setPreviewFilterId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const userDeclinedAiRef = useRef(false);
  const suppressAiPromptRef = useRef(false);
  const aiRunIdRef = useRef(0);
  const attemptedAiKeyRef = useRef<string | null>(null);
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isInIframe,
    isInStandaloneHost,
    install,
  } = usePWAInstall();

  const openGallery = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'installed') {
        showToast('Luma je nameščena.');
      }
      return;
    }
    setIsInstallGuideOpen(true);
  }, [install, isInstallable]);

  // Apply light / dark theme class on root HTML element
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveStoredTheme(theme);
  }, [theme]);

  // Persist modular filter configuration
  useEffect(() => {
    saveStoredFilters(filters);
  }, [filters]);

  // Persist default starting filter intensity
  useEffect(() => {
    saveStoredDefaultIntensity(defaultFilterIntensity);
  }, [defaultFilterIntensity]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Load image element whenever imageInfo.src changes
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    if (/^https?:\/\//i.test(imageInfo.src)) {
      try {
        if (new URL(imageInfo.src).origin !== window.location.origin) {
          img.crossOrigin = 'anonymous';
        }
      } catch {
        // Ignore invalid URL parsing
      }
    }
    img.onload = () => {
      if (cancelled) return;
      setSourceImage(img);
      setImageInfo((prev) => ({
        ...prev,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      }));
    };
    img.onerror = () => {
      if (cancelled) return;
      setSourceImage(null);
      showToast('Fotografije ni bilo mogoče naložiti.');
    };
    img.src = imageInfo.src;
    return () => {
      cancelled = true;
    };
  }, [imageInfo.src, showToast]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Generate live thumbnail previews for all filters when photo or filter list changes
  useEffect(() => {
    if (!sourceImage) {
      setThumbnails({});
      return;
    }
    const thumbs = generateFilterThumbnails(sourceImage, filters, 132);
    setThumbnails(thumbs);
  }, [sourceImage, filters]);

  // Push history snapshot before discrete edits
  const pushHistory = useCallback((current: EditState) => {
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneEditState(current)]);
    setFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [cloneEditState(editState), ...f.slice(0, MAX_HISTORY - 1)]);
      setEditState(previous);
      return prev.slice(0, -1);
    });
  }, [editState]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cloneEditState(editState)]);
      setEditState(next);
      return prev.slice(1);
    });
  }, [editState]);

  // Keyboard shortcuts (Undo / Redo / Hold Space for Before-After)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        isManagerOpen ||
        isExportOpen ||
        isSettingsOpen ||
        isAiPromptOpen
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key === '\\' && activeTab !== 'crop') {
        setShowOriginal(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\') {
        setShowOriginal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeTab, handleRedo, handleUndo, isExportOpen, isSettingsOpen, isManagerOpen, isAiPromptOpen]);

  const loadFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        showToast('Izberi veljavno slikovno datoteko.');
        return;
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      setImageInfo({
        name: file.name,
        src: url,
        naturalWidth: 0,
        naturalHeight: 0,
        isSample: false,
      });
      setSourceExif(null);
      setAiMaskEntry(null);
      attemptedAiKeyRef.current = null;
      setAiPortraitStatus('idle');
      setIsAutoStudioOn(false);
      setPreviewFilterId(null);
      extractExifFromFile(file).then((meta) => {
        if (objectUrlRef.current === url) {
          setSourceExif(meta);
        }
      });
      setEditState(cloneEditState(DEFAULT_EDIT_STATE));
      setPast([]);
      setFuture([]);
      setShowOriginal(false);
    },
    [showToast]
  );

  const loadSample = useCallback((sample: SamplePhoto) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setImageInfo({
      name: `${sample.id}.jpg`,
      src: sample.url,
      naturalWidth: 0,
      naturalHeight: 0,
      isSample: true,
    });
    setSourceExif(null);
    setAiMaskEntry(null);
    attemptedAiKeyRef.current = null;
    setAiPortraitStatus('idle');
    setIsAutoStudioOn(false);
    setPreviewFilterId(null);
    setEditState(cloneEditState(DEFAULT_EDIT_STATE));
    setPast([]);
    setFuture([]);
    setShowOriginal(false);
  }, []);

  // Filter actions
  const activeFilter = useMemo(
    () => filters.find((f) => f.id === editState.filterId) ?? filters[0],
    [filters, editState.filterId]
  );

  const isPortraitFilterActive = Boolean(
    activeFilter && !activeFilter.isOriginal && (activeFilter.recipe.backgroundBlur ?? 0) > 0
  );

  const cropKey = useMemo(() => {
    const c = editState.crop;
    return `${c.rotateSteps}:${c.flipX ? 1 : 0}:${c.flipY ? 1 : 0}:${c.straighten.toFixed(1)}:${c.rect.x.toFixed(3)}:${c.rect.y.toFixed(3)}:${c.rect.width.toFixed(3)}:${c.rect.height.toFixed(3)}`;
  }, [editState.crop]);

  const currentAiKey = `${imageInfo.src}|${cropKey}|${activeTab === 'crop' ? 'u' : 'c'}`;

  const runPortraitSegmentation = useCallback(
    async (notifyDownload = false) => {
      if (!sourceImage) return;
      const runId = ++aiRunIdRef.current;
      const targetKey = currentAiKey;
      attemptedAiKeyRef.current = targetKey;
      const needsDownload = !isPortraitModelLoaded();

      setAiPortraitStatus('loading');
      if (needsDownload && notifyDownload) {
        showToast('Prenašam AI model za zaznavo osebe …');
      }

      try {
        const base = document.createElement('canvas');
        drawTransformedImage(base, sourceImage, editState.crop, {
          applyCrop: activeTab !== 'crop',
          maxDim: 1024,
        });
        const result = await computeBackgroundBlurMask(base);
        if (aiRunIdRef.current !== runId) return;

        if (result) {
          setAiMaskEntry({ key: targetKey, mask: result.backgroundMask });
          setAiPortraitStatus('ready');
          if (needsDownload) {
            showToast('AI zaznava osebe je pripravljena.');
          }
        } else {
          setAiMaskEntry(null);
          setAiPortraitStatus('no-person');
        }
      } catch {
        if (aiRunIdRef.current !== runId) return;
        setAiMaskEntry(null);
        setAiPortraitStatus('error');
        showToast('AI modela ni bilo mogoče prenesti. Uporabljam ročni fokus.');
      }
    },
    [sourceImage, currentAiKey, editState.crop, activeTab, showToast]
  );

  // Trigger AI portrait segmentation (never silently downloads before user approves)
  useEffect(() => {
    if (!isPortraitFilterActive || !sourceImage) {
      if (!isPortraitFilterActive) {
        setAiPortraitStatus('idle');
      }
      return;
    }

    if (aiMaskEntry && aiMaskEntry.key === currentAiKey) {
      setAiPortraitStatus('ready');
      return;
    }

    if (attemptedAiKeyRef.current === currentAiKey) {
      return;
    }

    if (hasApprovedPortraitModel()) {
      void runPortraitSegmentation(true);
    } else if (!userDeclinedAiRef.current && !suppressAiPromptRef.current) {
      setAiPortraitStatus('needs-download');
      setIsAiPromptOpen(true);
    } else {
      setAiPortraitStatus('needs-download');
    }
  }, [isPortraitFilterActive, sourceImage, currentAiKey, aiMaskEntry, runPortraitSegmentation]);

  // Clear temporary hover preview when switching away from the Filters tab
  useEffect(() => {
    if (activeTab !== 'filters' && previewFilterId !== null) {
      setPreviewFilterId(null);
    }
  }, [activeTab, previewFilterId]);

  const computeNextFilterIntensity = useCallback(
    (nextId: string, currentId: string, currentIntensity: number) => {
      if (nextId === 'original') return defaultFilterIntensity;
      const nextPreset = filters.find((f) => f.id === nextId);
      const prevPreset = filters.find((f) => f.id === currentId);
      const nextCustomStart =
        nextPreset && !nextPreset.isOriginal && typeof nextPreset.defaultIntensity === 'number'
          ? nextPreset.defaultIntensity
          : undefined;
      const prevHadCustomStart =
        prevPreset && !prevPreset.isOriginal && typeof prevPreset.defaultIntensity === 'number';
      if (nextCustomStart !== undefined) return nextCustomStart;
      if (currentId === 'original' || prevHadCustomStart) return defaultFilterIntensity;
      return currentIntensity;
    },
    [filters, defaultFilterIntensity]
  );

  const effectivePreviewId =
    activeTab === 'filters' && previewFilterId && previewFilterId !== editState.filterId
      ? previewFilterId
      : null;

  const effectiveCanvasFilter = useMemo(
    () =>
      effectivePreviewId
        ? (filters.find((f) => f.id === effectivePreviewId) ?? activeFilter)
        : activeFilter,
    [effectivePreviewId, filters, activeFilter]
  );

  const effectiveCanvasIntensity = effectivePreviewId
    ? computeNextFilterIntensity(effectivePreviewId, editState.filterId, editState.filterIntensity)
    : editState.filterIntensity;

  const isEffectivePortraitActive = Boolean(
    effectiveCanvasFilter &&
      !effectiveCanvasFilter.isOriginal &&
      (effectiveCanvasFilter.recipe.backgroundBlur ?? 0) > 0
  );

  const activeAiBackgroundMask =
    isPortraitFilterActive && aiMaskEntry && aiMaskEntry.key === currentAiKey
      ? aiMaskEntry.mask
      : null;

  const canvasAiBackgroundMask =
    isEffectivePortraitActive && aiMaskEntry && aiMaskEntry.key === currentAiKey
      ? aiMaskEntry.mask
      : null;

  const handleConfirmAiDownload = () => {
    userDeclinedAiRef.current = false;
    suppressAiPromptRef.current = false;
    attemptedAiKeyRef.current = null;
    setIsAiPromptOpen(false);
    void runPortraitSegmentation(true);
  };

  const handleUseManualFocus = () => {
    userDeclinedAiRef.current = true;
    setIsAiPromptOpen(false);
    setAiPortraitStatus('needs-download');
  };

  const applySelectedFilter = (
    id: string,
    options?: { silentHistory?: boolean; skipAiPrompt?: boolean }
  ) => {
    if (id === editState.filterId) {
      // Explicit click on already-active Portret allows reopening AI prompt if not declined
      if (!options?.skipAiPrompt && id === 'portrait' && !hasApprovedPortraitModel() && !userDeclinedAiRef.current) {
        suppressAiPromptRef.current = false;
        setIsAiPromptOpen(true);
      }
      return;
    }
    if (!options?.silentHistory) {
      pushHistory(editState);
    }
    suppressAiPromptRef.current = Boolean(options?.skipAiPrompt);
    setPreviewFilterId(null);

    const nextIntensity = computeNextFilterIntensity(
      id,
      editState.filterId,
      editState.filterIntensity
    );

    setEditState((prev) => ({
      ...prev,
      filterId: id,
      filterIntensity: nextIntensity,
    }));
    setShowOriginal(false);
  };

  const handleSelectFilter = (id: string) => applySelectedFilter(id);
  const handleScrollSelectFilter = (id: string) =>
    applySelectedFilter(id, { silentHistory: true, skipAiPrompt: true });

  const handleIntensityChange = (value: number) => {
    setEditState((prev) => ({ ...prev, filterIntensity: value }));
  };

  // Adjustments
  const handleAdjustChange = (key: AdjustKey, value: number) => {
    setEditState((prev) => ({
      ...prev,
      adjustments: { ...prev.adjustments, [key]: value },
    }));
  };

  const handleResetAdjustments = () => {
    pushHistory(editState);
    setEditState((prev) => ({
      ...prev,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
    }));
    setIsAutoStudioOn(false);
  };

  const hasAdjustChanges = Object.values(editState.adjustments).some((v) => v !== 0);
  const isAutoAdjustActive = isAutoStudioOn && hasAdjustChanges;

  const handleAutoStudio = () => {
    if (!sourceImage) return;
    if (isAutoAdjustActive) {
      pushHistory(editState);
      setEditState((prev) => ({
        ...prev,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
      }));
      setIsAutoStudioOn(false);
      setShowOriginal(false);
      showToast('AI izklopljen.');
      return;
    }
    const autoAdjust = analyzeAutoStudio(sourceImage, editState.crop);
    pushHistory(editState);
    setEditState((prev) => ({
      ...prev,
      adjustments: autoAdjust,
    }));
    setIsAutoStudioOn(true);
    setShowOriginal(false);
    showToast('AI uveljavljen.');
  };

  // Crop & Straighten
  const handleCropRectChange = (rect: CropRect) => {
    setEditState((prev) => ({
      ...prev,
      crop: { ...prev.crop, rect },
    }));
  };

  const handleStraightenChange = (deg: number) => {
    setEditState((prev) => ({
      ...prev,
      crop: { ...prev.crop, straighten: Math.round(deg * 10) / 10 },
    }));
  };

  const handleAutoStraighten = () => {
    if (!sourceImage) return;
    const { angle } = detectHorizonAngle(sourceImage, editState.crop);
    pushHistory(editState);
    setEditState((prev) => ({
      ...prev,
      crop: { ...prev.crop, straighten: angle },
    }));
    if (Math.abs(angle) < 0.15) {
      showToast('Obzorje je že ravno (0.0°).');
    } else {
      const formatted = angle > 0 ? `+${angle.toFixed(1)}°` : `${angle.toFixed(1)}°`;
      showToast(`Samodejno poravnano na ${formatted}.`);
    }
  };

  const handleAspectChange = (aspectRatio: AspectRatioOption) => {
    if (!sourceImage) return;
    pushHistory(editState);
    const rect = computeAspectCropRect(
      aspectRatio,
      sourceImage.naturalWidth,
      sourceImage.naturalHeight,
      editState.crop.rotateSteps
    );
    setEditState((prev) => ({
      ...prev,
      crop: { ...prev.crop, aspectRatio, rect },
    }));
  };

  const handleRotate = (delta: number) => {
    pushHistory(editState);
    setEditState((prev) => {
      const rotateSteps = (prev.crop.rotateSteps + delta + 4) % 4;
      const rect = sourceImage
        ? computeAspectCropRect(
            prev.crop.aspectRatio,
            sourceImage.naturalWidth,
            sourceImage.naturalHeight,
            rotateSteps
          )
        : { x: 0, y: 0, width: 1, height: 1 };
      return {
        ...prev,
        crop: { ...prev.crop, rotateSteps, rect },
      };
    });
  };

  const handleFlip = (axis: 'x' | 'y') => {
    pushHistory(editState);
    setEditState((prev) => ({
      ...prev,
      crop: {
        ...prev.crop,
        flipX: axis === 'x' ? !prev.crop.flipX : prev.crop.flipX,
        flipY: axis === 'y' ? !prev.crop.flipY : prev.crop.flipY,
      },
    }));
  };

  const handleResetCrop = () => {
    pushHistory(editState);
    setEditState((prev) => ({
      ...prev,
      crop: { ...DEFAULT_CROP, rect: { ...DEFAULT_CROP.rect } },
    }));
  };

  const handleResetAll = () => {
    pushHistory(editState);
    setEditState(cloneEditState(DEFAULT_EDIT_STATE));
    setShowOriginal(false);
    showToast('Vsi popravki ponastavljeni.');
  };

  // Modular Filter Manager handlers
  const handleToggleFilterEnabled = (id: string) => {
    setFilters((prev) => {
      const next = prev.map((f) => (f.id === id && !f.isOriginal ? { ...f, enabled: !f.enabled } : f));
      const toggled = next.find((f) => f.id === id);
      if (toggled && !toggled.enabled && editState.filterId === id) {
        setEditState((cur) => ({ ...cur, filterId: 'original' }));
      }
      return next;
    });
  };

  const handleMoveFilter = (id: string, direction: 'up' | 'down') => {
    setFilters((prev) => {
      const original = prev.find((f) => f.isOriginal);
      const rest = prev.filter((f) => !f.isOriginal);
      const idx = rest.findIndex((f) => f.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= rest.length) return prev;
      const reordered = [...rest];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);
      return original ? [original, ...reordered] : reordered;
    });
  };

  const handleRenameFilter = (id: string, newName: string) => {
    setFilters((prev) => prev.map((f) => (f.id === id ? { ...f, name: newName } : f)));
  };

  const handleFilterDefaultIntensityChange = (id: string, value: number | undefined) => {
    const normalized =
      typeof value === 'number' ? Math.max(10, Math.min(100, Math.round(value))) : undefined;
    setFilters((prev) =>
      prev.map((f) => (f.id === id ? { ...f, defaultIntensity: normalized } : f))
    );
    if (editState.filterId === id) {
      setEditState((prev) => ({
        ...prev,
        filterIntensity: normalized ?? defaultFilterIntensity,
      }));
    }
  };

  const handleDeleteCustomFilter = (id: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== id));
    if (editState.filterId === id) {
      setEditState((prev) => ({ ...prev, filterId: 'original' }));
    }
    showToast('Filter izbrisan.');
  };

  const handleSaveCurrentAsFilter = (name: string) => {
    const recipe = combineRecipe(
      activeFilter?.recipe ?? EMPTY_RECIPE,
      editState.filterIntensity,
      editState.adjustments
    );
    const newPreset: FilterPreset = {
      id: `custom-${Date.now()}`,
      name,
      defaultName: name,
      enabled: true,
      isCustom: true,
      recipe,
    };
    setFilters((prev) => [...prev, newPreset]);
    setEditState((prev) => ({
      ...prev,
      filterId: newPreset.id,
      filterIntensity: 100,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
    }));
    showToast(`Dodan filter »${name}«.`);
  };

  const handleResetFiltersDefault = () => {
    setFilters(cloneFilterPresets(DEFAULT_FILTERS));
    if (!DEFAULT_FILTERS.some((f) => f.id === editState.filterId)) {
      setEditState((prev) => ({ ...prev, filterId: 'original' }));
    }
    showToast('Privzeti filtri obnovljeni.');
  };

  const hasColorEdits =
    editState.filterId !== 'original' ||
    Object.values(editState.adjustments).some((v) => v !== 0);

  const hasCropEdits =
    editState.crop.straighten !== 0 ||
    editState.crop.rotateSteps !== 0 ||
    editState.crop.flipX ||
    editState.crop.flipY ||
    editState.crop.rect.x > 0.002 ||
    editState.crop.rect.y > 0.002 ||
    editState.crop.rect.width < 0.998 ||
    editState.crop.rect.height < 0.998;

  const hasAnyEdits = hasColorEdits || hasCropEdits;

  const outputDims = useMemo(() => {
    if (!sourceImage) return null;
    return getOutputDimensions(
      sourceImage.naturalWidth,
      sourceImage.naturalHeight,
      editState.crop
    );
  }, [sourceImage, editState.crop]);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#F5F5F7] text-[#141417] dark:bg-[#0D0D0F] dark:text-[#F4F4F5] transition-colors duration-200">
      {/* Hidden native gallery/file picker triggered directly by Odpri */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) loadFile(file);
          e.target.value = '';
        }}
      />

      {/* Compact single-row Top App Bar */}
      <header className="pt-safe flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/90 bg-white/95 px-3 sm:px-5 backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#131316]/95">
        <div className="flex min-w-0 items-center">
          <button
            type="button"
            onClick={openGallery}
            className="flex h-10 shrink-0 items-center gap-2 rounded-xl px-1 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
            title="Odpri fotografijo iz galerije"
          >
            <img
              src="./pwa-192x192.png"
              alt="Luma"
              className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/15"
            />
            <span className="flex flex-col items-start leading-none whitespace-nowrap">
              <span className="text-[16px] font-bold tracking-tight" aria-label="Luma">
                {['L', 'u', 'm', 'a'].map((ch, idx) => (
                  <span
                    key={ch}
                    className="luma-letter"
                    style={{ animationDelay: `${idx * 0.42}s` }}
                    aria-hidden="true"
                  >
                    {ch}
                  </span>
                ))}
              </span>
              <span className="mt-0.5 text-[9.5px] font-medium tracking-wide text-zinc-500 dark:text-zinc-400">
                by m4dj <span className="opacity-65 font-mono">· {APP_VERSION}</span>
              </span>
            </span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {/* Install as App icon (shown only while not installed) */}
          {!isInstalled && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-transparent text-sky-600/80 hover:bg-sky-500/8 hover:text-sky-600 dark:text-sky-400/75 dark:hover:bg-sky-400/10 dark:hover:text-sky-300 transition-colors"
              title="Namesti aplikacijo Luma"
              aria-label="Namesti aplikacijo"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-[19px] w-[19px]"
                aria-hidden="true"
              >
                <rect x="5.5" y="2.5" width="13" height="19" rx="2.5" />
                <g className="install-arrow-pulse">
                  <path d="M12 7.5v7" />
                  <path d="M9.2 11.9 12 14.7l2.8-2.8" />
                </g>
              </svg>
            </button>
          )}

          {/* Undo / Redo */}
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:hover:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white transition-colors"
            title="Razveljavi (Ctrl+Z)"
            aria-label="Razveljavi"
          >
            <Undo2 className="h-[17px] w-[17px]" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:hover:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white transition-colors"
            title="Uveljavi (Ctrl+Shift+Z)"
            aria-label="Uveljavi"
          >
            <Redo2 className="h-[17px] w-[17px]" strokeWidth={1.8} />
          </button>

          {/* Settings button (Theme, sample photos, default filter intensity) */}
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white transition-colors"
            title="Nastavitve (preobleka, primeri fotografij)"
            aria-label="Nastavitve"
          >
            <Settings className="h-[17px] w-[17px]" strokeWidth={1.8} />
          </button>

          {/* Primary Save / Export CTA — label always visible so it is never confused with install */}
          <button
            type="button"
            disabled={!sourceImage}
            onClick={() => setIsExportOpen(true)}
            className="ml-1 flex h-8 sm:h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E8722B] px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#D4611D] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            aria-label="Shrani sliko"
            title="Izvozi / shrani urejeno fotografijo"
          >
            <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2} />
            <span>Shrani</span>
          </button>
        </div>
      </header>

      {/* Main workspace: stacked on mobile, side-by-side studio on desktop */}
      <main className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Photo Canvas Area */}
        <section className="relative flex flex-1 min-h-0 flex-col overflow-hidden bg-[#EAEAEF] dark:bg-[#09090B]">
          <CanvasStage
            sourceImage={sourceImage}
            activeFilter={effectiveCanvasFilter}
            filterIntensity={effectiveCanvasIntensity}
            adjustments={editState.adjustments}
            crop={editState.crop}
            focusPoint={editState.focusPoint}
            aiBackgroundMask={canvasAiBackgroundMask}
            activeTab={activeTab}
            hasColorEdits={hasColorEdits}
            showOriginal={showOriginal}
            onHoldOriginalChange={setShowOriginal}
            onCropRectChange={handleCropRectChange}
            onFocusPointChange={(pt: FocusPoint) =>
              setEditState((prev) => ({ ...prev, focusPoint: pt }))
            }
            onFileDrop={loadFile}
            onQuickOpenUpload={openGallery}
          />

          {/* Subtle Toast notification */}
          {toast && (
            <div className="pointer-events-none absolute top-4 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-zinc-900/90 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-sm dark:bg-zinc-100 dark:text-zinc-900">
              {toast}
            </div>
          )}
        </section>

        {/* Editing Panel: Bottom dock on mobile, Right studio sidebar on desktop */}
        <aside className="flex shrink-0 flex-col border-t border-zinc-200/90 bg-white dark:border-zinc-800/80 dark:bg-[#151518] lg:h-full lg:w-[348px] xl:w-[372px] lg:border-t-0 lg:border-l">
          {/* Desktop Segmented Tool Tabs */}
          <div className="hidden lg:grid grid-cols-3 gap-1 border-b border-zinc-200/80 p-3 dark:border-zinc-800/80">
            {[
              { id: 'filters' as ToolTab, label: 'Filtri', icon: Aperture },
              { id: 'adjust' as ToolTab, label: 'Prilagodi', icon: Sliders },
              { id: 'crop' as ToolTab, label: 'Obreži', icon: Crop },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#E8722B]/12 text-[#E8722B]'
                      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4" strokeWidth={active ? 2 : 1.75} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Active tool body */}
          <div className="flex-1 overflow-y-auto px-4 py-3 lg:p-5">
            {activeTab === 'filters' && (
              <FilterPanel
                filters={filters}
                activeFilterId={editState.filterId}
                previewFilterId={effectivePreviewId}
                filterIntensity={editState.filterIntensity}
                previewIntensity={effectivePreviewId ? effectiveCanvasIntensity : null}
                defaultIntensity={
                  activeFilter && !activeFilter.isOriginal
                    ? (activeFilter.defaultIntensity ?? defaultFilterIntensity)
                    : defaultFilterIntensity
                }
                thumbnails={thumbnails}
                portraitAiStatus={aiPortraitStatus}
                onSelectFilter={handleSelectFilter}
                onPreviewFilterChange={setPreviewFilterId}
                onScrollSelectFilter={handleScrollSelectFilter}
                onIntensityChange={handleIntensityChange}
                onOpenManager={() => setIsManagerOpen(true)}
                onRequestAiDownload={() => setIsAiPromptOpen(true)}
              />
            )}

            {activeTab === 'adjust' && (
              <AdjustPanel
                adjustments={editState.adjustments}
                isAutoActive={isAutoAdjustActive}
                onChange={handleAdjustChange}
                onResetAll={handleResetAdjustments}
                onAutoStudio={handleAutoStudio}
              />
            )}

            {activeTab === 'crop' && (
              <CropPanel
                crop={editState.crop}
                onStraightenChange={handleStraightenChange}
                onAutoStraighten={handleAutoStraighten}
                onAspectChange={handleAspectChange}
                onRotateLeft={() => handleRotate(-1)}
                onRotateRight={() => handleRotate(1)}
                onFlipX={() => handleFlip('x')}
                onFlipY={() => handleFlip('y')}
                onResetCrop={handleResetCrop}
              />
            )}
          </div>

          {/* Desktop subtle footer inside inspector */}
          <div className="hidden lg:flex items-center justify-between gap-2 border-t border-zinc-200/80 px-5 py-3 text-[11px] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
            <span className="truncate font-mono tabular-nums">
              {outputDims ? `${outputDims.width} × ${outputDims.height} px` : imageInfo.name}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {hasAnyEdits && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="flex items-center gap-1 font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  Ponastavi
                </button>
              )}
              <button
                type="button"
                onClick={openGallery}
                className="font-medium text-[#E8722B] hover:underline whitespace-nowrap"
              >
                Zamenjaj sliko
              </button>
            </div>
          </div>

          {/* Mobile Bottom Navigation Bar (Xiaomi Gallery thumb zone) */}
          <nav className="pb-safe grid grid-cols-3 border-t border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-[#131316] lg:hidden">
            {[
              { id: 'filters' as ToolTab, label: 'Filtri', icon: Aperture, activeDot: editState.filterId !== 'original' },
              {
                id: 'adjust' as ToolTab,
                label: 'Prilagodi',
                icon: Sliders,
                activeDot: Object.values(editState.adjustments).some((v) => v !== 0),
              },
              { id: 'crop' as ToolTab, label: 'Obreži', icon: Crop, activeDot: hasCropEdits },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex h-14 flex-col items-center justify-center gap-0.5 transition-colors ${
                    isActive
                      ? 'text-[#E8722B]'
                      : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  <div className="relative">
                    <Icon className="h-[20px] w-[20px]" strokeWidth={isActive ? 2.1 : 1.7} />
                    {tab.activeDot && (
                      <span className="absolute -right-1.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#E8722B]" />
                    )}
                  </div>
                  <span className="text-[10.5px] font-medium whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>
      </main>

      {/* Modals / Sheets */}
      <FilterManagerModal
        isOpen={isManagerOpen}
        filters={filters}
        thumbnails={thumbnails}
        hasCurrentEdits={hasColorEdits}
        defaultIntensity={defaultFilterIntensity}
        onDefaultIntensityChange={(val) => {
          setDefaultFilterIntensity(val);
          if (editState.filterId === 'original') {
            setEditState((prev) => ({ ...prev, filterIntensity: val }));
          }
        }}
        onClose={() => setIsManagerOpen(false)}
        onToggleEnabled={handleToggleFilterEnabled}
        onMoveFilter={handleMoveFilter}
        onRenameFilter={handleRenameFilter}
        onSetFilterDefaultIntensity={handleFilterDefaultIntensityChange}
        onDeleteCustom={handleDeleteCustomFilter}
        onSaveCurrentAsFilter={handleSaveCurrentAsFilter}
        onResetDefaults={handleResetFiltersDefault}
      />

      <ExportModal
        isOpen={isExportOpen}
        fileName={imageInfo.name}
        sourceImage={sourceImage}
        sourceExif={sourceExif}
        activeFilter={activeFilter}
        filterIntensity={editState.filterIntensity}
        adjustments={editState.adjustments}
        crop={editState.crop}
        focusPoint={editState.focusPoint}
        aiBackgroundMask={activeTab !== 'crop' ? activeAiBackgroundMask : null}
        onClose={() => setIsExportOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        theme={theme}
        samples={SAMPLE_PHOTOS}
        activeSampleUrl={imageInfo.src}
        defaultFilterIntensity={defaultFilterIntensity}
        showInstallButton={!isInstalled}
        onClose={() => setIsSettingsOpen(false)}
        onThemeChange={setTheme}
        onPickSample={loadSample}
        onDefaultIntensityChange={(val) => {
          setDefaultFilterIntensity(val);
          if (editState.filterId === 'original') {
            setEditState((prev) => ({ ...prev, filterIntensity: val }));
          }
        }}
        onInstallPWA={handleInstallClick}
      />

      <PWAInstallModal
        isOpen={isInstallGuideOpen}
        isIOS={isIOS}
        isInIframe={isInIframe}
        isInStandaloneHost={isInStandaloneHost}
        onClose={() => setIsInstallGuideOpen(false)}
      />

      <AIModelModal
        isOpen={isAiPromptOpen}
        onConfirmDownload={handleConfirmAiDownload}
        onUseManualFocus={handleUseManualFocus}
      />
    </div>
  );
}
