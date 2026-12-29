import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { FilterPreset } from '../types/editor';

interface FilterManagerModalProps {
  isOpen: boolean;
  filters: FilterPreset[];
  thumbnails: Record<string, string>;
  hasCurrentEdits: boolean;
  defaultIntensity: number;
  onDefaultIntensityChange: (value: number) => void;
  onClose: () => void;
  onToggleEnabled: (id: string) => void;
  onMoveFilter: (id: string, direction: 'up' | 'down') => void;
  onRenameFilter: (id: string, newName: string) => void;
  onSetFilterDefaultIntensity: (id: string, value: number | undefined) => void;
  onDeleteCustom: (id: string) => void;
  onSaveCurrentAsFilter: (name: string) => void;
  onResetDefaults: () => void;
}

export const FilterManagerModal: React.FC<FilterManagerModalProps> = ({
  isOpen,
  filters,
  thumbnails,
  hasCurrentEdits,
  defaultIntensity,
  onDefaultIntensityChange,
  onClose,
  onToggleEnabled,
  onMoveFilter,
  onRenameFilter,
  onSetFilterDefaultIntensity,
  onDeleteCustom,
  onSaveCurrentAsFilter,
  onResetDefaults,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [expandedIntensityId, setExpandedIntensityId] = useState<string | null>(null);
  const [newFilterName, setNewFilterName] = useState('');

  if (!isOpen) return null;

  const editableFilters = filters.filter((f) => !f.isOriginal);
  const enabledCount = editableFilters.filter((f) => f.enabled).length;

  const beginRename = (preset: FilterPreset) => {
    setExpandedIntensityId(null);
    setEditingId(preset.id);
    setEditingName(preset.name);
  };

  const commitRename = () => {
    if (editingId && editingName.trim()) {
      onRenameFilter(editingId, editingName.trim());
    }
    setEditingId(null);
    setEditingName('');
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFilterName.trim();
    if (!trimmed) return;
    onSaveCurrentAsFilter(trimmed);
    setNewFilterName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Upravljanje filtrov"
    >
      <div
        className="flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-zinc-900 shadow-2xl dark:bg-[#16161A] dark:text-zinc-100 sm:max-w-lg sm:rounded-2xl border border-zinc-200/80 dark:border-zinc-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Upravljanje filtrov</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {enabledCount} od {editableFilters.length} prikazanih · spremeni vrstni red ali ime
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors"
            aria-label="Zapri"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter list */}
        <div className="flex-1 overflow-y-auto px-3 py-2 divide-y divide-zinc-100 dark:divide-zinc-800/80">
          {editableFilters.map((preset, index) => {
            const isFirst = index === 0;
            const isLast = index === editableFilters.length - 1;
            const isEditing = editingId === preset.id;
            const isIntensityOpen = expandedIntensityId === preset.id && !isEditing;
            const hasCustomIntensity = typeof preset.defaultIntensity === 'number';
            const effectiveStart = preset.defaultIntensity ?? defaultIntensity;
            const thumb = thumbnails[preset.id];

            return (
              <div key={preset.id} className="transition-opacity">
                <div className="flex items-center gap-2.5 py-2.5 px-2">
                {/* Preview swatch */}
                <div
                  className={`h-11 w-11 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10 dark:ring-white/10 ${
                    !preset.enabled ? 'opacity-40 grayscale' : ''
                  }`}
                >
                  {thumb ? (
                    <img src={thumb} alt={preset.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full bg-zinc-200 dark:bg-zinc-800" />
                  )}
                </div>

                {/* Name or inline rename input */}
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename();
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        autoFocus
                        maxLength={24}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-[#E8722B] bg-zinc-50 px-2.5 text-sm text-zinc-900 focus:outline-none dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        type="submit"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E8722B] text-white"
                        aria-label="Shrani ime"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex flex-col">
                      <span
                        className={`truncate text-sm font-medium ${
                          preset.enabled
                            ? 'text-zinc-900 dark:text-zinc-100'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {preset.name}
                      </span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span>
                          {preset.isCustom ? 'Moj filter' : preset.enabled ? 'Prikazan' : 'Skrit'}
                          {!preset.isCustom && preset.name !== preset.defaultName
                            ? ` · ${preset.defaultName}`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIntensityId((prev) =>
                              prev === preset.id ? null : preset.id
                            )
                          }
                          style={
                            !hasCustomIntensity && !isIntensityOpen
                              ? { animationDelay: `${index * 0.32}s` }
                              : undefined
                          }
                          className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums transition-colors ${
                            hasCustomIntensity || isIntensityOpen
                              ? 'bg-[#E8722B]/12 text-[#E8722B] font-semibold ring-1 ring-[#E8722B]/25'
                              : 'intensity-chip-hint bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                          }`}
                          title="Nastavi začetno jakost samo za ta filter"
                          aria-label={`Začetna jakost za ${preset.name}: ${effectiveStart}%`}
                        >
                          <span>{effectiveStart}%</span>
                          <ChevronDown
                            className={`h-3 w-3 opacity-70 transition-transform duration-150 ${
                              isIntensityOpen ? 'rotate-180' : ''
                            }`}
                            strokeWidth={2.2}
                          />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions */}
                {!isEditing && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={isFirst}
                      onClick={() => onMoveFilter(preset.id, 'up')}
                      className="flex h-10 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-25 disabled:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors"
                      aria-label="Premakni gor"
                      title="Premakni višje"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLast}
                      onClick={() => onMoveFilter(preset.id, 'down')}
                      className="flex h-10 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-25 disabled:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors"
                      aria-label="Premakni dol"
                      title="Premakni nižje"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => beginRename(preset)}
                      className="flex h-10 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors"
                      aria-label="Preimenuj"
                      title="Preimenuj filter"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleEnabled(preset.id)}
                      className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                        preset.enabled
                          ? 'text-[#E8722B] hover:bg-[#E8722B]/10'
                          : 'text-zinc-400 hover:bg-zinc-100 dark:text-zinc-500 dark:hover:bg-zinc-800'
                      }`}
                      aria-label={preset.enabled ? 'Skrij filter' : 'Prikaži filter'}
                      title={preset.enabled ? 'Skrij iz izbora' : 'Prikaži v izboru'}
                    >
                      {preset.enabled ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
                    </button>
                    {preset.isCustom && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustom(preset.id)}
                        className="flex h-10 w-9 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors"
                        aria-label="Izbriši filter"
                        title="Izbriši moj filter"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
                </div>

                {/* Inline per-filter starting intensity drawer */}
                {isIntensityOpen && (
                  <div className="mx-2 mb-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/90 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300 truncate">
                        Začetna jakost · {preset.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                          {effectiveStart}%
                        </span>
                        {hasCustomIntensity && (
                          <button
                            type="button"
                            onClick={() => onSetFilterDefaultIntensity(preset.id, undefined)}
                            className="rounded-md bg-zinc-200/80 px-1.5 py-0.5 text-[10.5px] font-medium text-zinc-700 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 transition-colors"
                            title={`Povrni na splošno vrednost (${defaultIntensity}%)`}
                          >
                            Splošno ({defaultIntensity}%)
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={effectiveStart}
                      onChange={(e) =>
                        onSetFilterDefaultIntensity(preset.id, Number(e.target.value))
                      }
                      className="studio-slider mt-0.5"
                      style={{
                        backgroundImage: `linear-gradient(to right, #E8722B 0%, #E8722B ${((effectiveStart - 10) / 90) * 100}%, var(--slider-track) ${((effectiveStart - 10) / 90) * 100}%, var(--slider-track) 100%)`,
                        backgroundSize: '100% 3px',
                        backgroundPosition: 'center',
                        backgroundRepeat: 'no-repeat',
                      }}
                      aria-label={`Začetna jakost za ${preset.name}`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Default start intensity & save current adjustments as a new custom filter */}
        <div className="border-t border-zinc-200/80 bg-zinc-50/70 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="mb-3 flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                Začetna jakost za vse filtre (privzeto)
              </span>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {defaultIntensity}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={defaultIntensity}
              onChange={(e) => onDefaultIntensityChange(Number(e.target.value))}
              className="studio-slider"
              style={{
                backgroundImage: `linear-gradient(to right, #E8722B 0%, #E8722B ${((defaultIntensity - 10) / 90) * 100}%, var(--slider-track) ${((defaultIntensity - 10) / 90) * 100}%, var(--slider-track) 100%)`,
                backgroundSize: '100% 3px',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
              }}
              aria-label="Začetna jakost filtra"
            />
          </div>

          <form onSubmit={handleCreateCustom} className="flex items-center gap-2">
            <input
              type="text"
              value={newFilterName}
              onChange={(e) => setNewFilterName(e.target.value)}
              placeholder={
                hasCurrentEdits
                  ? 'Ime novega filtra iz trenutnih popravkov'
                  : 'Dodaj nov filter (najprej prilagodi sliko)'
              }
              maxLength={24}
              className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#E8722B] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <button
              type="submit"
              disabled={!newFilterName.trim()}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#E8722B] px-3.5 text-sm font-medium text-white hover:bg-[#D4611D] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Shrani
            </button>
          </form>

          <div className="mt-3 flex items-center justify-between">
            <button
              type="button"
              onClick={onResetDefaults}
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Ponastavi privzeto
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-zinc-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white transition-colors"
            >
              Končano
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
