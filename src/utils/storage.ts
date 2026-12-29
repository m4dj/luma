import { DEFAULT_FILTERS, cloneFilterPresets } from '../data/defaultFilters';
import { FilterPreset, ThemeMode } from '../types/editor';

const FILTERS_STORAGE_KEY = 'm4dj_photo_editor_filters_v1';
const THEME_STORAGE_KEY = 'm4dj_photo_editor_theme_v1';
const DEFAULT_INTENSITY_STORAGE_KEY = 'luma_default_filter_intensity_v1';

export function loadStoredFilters(): FilterPreset[] {
  try {
    const raw = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return cloneFilterPresets(DEFAULT_FILTERS);
    const parsed = JSON.parse(raw) as FilterPreset[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return cloneFilterPresets(DEFAULT_FILTERS);
    }

    const defaultById = new Map(DEFAULT_FILTERS.map((f) => [f.id, f]));

    // Validate stored items and enrich built-in recipes with any newly added fields (e.g. shadows/highlights)
    const valid = parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          item.recipe &&
          typeof item.recipe.brightness === 'number'
      )
      .map((item) => {
        const sanitizedIntensity =
          typeof item.defaultIntensity === 'number' &&
          Number.isFinite(item.defaultIntensity) &&
          item.defaultIntensity >= 10 &&
          item.defaultIntensity <= 100
            ? Math.round(item.defaultIntensity)
            : undefined;

        if (!item.isCustom && defaultById.has(item.id)) {
          const def = defaultById.get(item.id)!;
          return {
            ...item,
            defaultIntensity: sanitizedIntensity,
            recipe: {
              ...def.recipe,
              shadowTint: [...def.recipe.shadowTint] as [number, number, number],
              highlightTint: [...def.recipe.highlightTint] as [number, number, number],
            },
          };
        }
        return {
          ...item,
          defaultIntensity: sanitizedIntensity,
        };
      });

    const existingIds = new Set(valid.map((f) => f.id));
    const missingDefaults = cloneFilterPresets(
      DEFAULT_FILTERS.filter((f) => !f.isOriginal && !existingIds.has(f.id))
    );

    const original = valid.find((f) => f.id === 'original') ?? cloneFilterPresets([DEFAULT_FILTERS[0]])[0];
    const others = valid.filter((f) => f.id !== 'original');

    // Place newly introduced enabled defaults (like Dramatic / Street) near the top while keeping user order intact
    const newEnabled = missingDefaults.filter((f) => f.enabled);
    const newHidden = missingDefaults.filter((f) => !f.enabled);

    return [
      { ...original, enabled: true, isOriginal: true },
      ...newEnabled,
      ...others,
      ...newHidden,
    ];
  } catch {
    return cloneFilterPresets(DEFAULT_FILTERS);
  }
}

export function saveStoredFilters(filters: FilterPreset[]): void {
  try {
    localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') {
      return raw;
    }
  } catch {
    // Ignore
  }
  return 'dark';
}

export function saveStoredTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore
  }
}

export function loadStoredDefaultIntensity(): number {
  try {
    const raw = localStorage.getItem(DEFAULT_INTENSITY_STORAGE_KEY);
    if (raw === null) return 50;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 100) {
      return Math.round(parsed);
    }
  } catch {
    // Ignore
  }
  return 50;
}

export function saveStoredDefaultIntensity(value: number): void {
  try {
    localStorage.setItem(
      DEFAULT_INTENSITY_STORAGE_KEY,
      String(Math.max(10, Math.min(100, Math.round(value))))
    );
  } catch {
    // Ignore
  }
}
