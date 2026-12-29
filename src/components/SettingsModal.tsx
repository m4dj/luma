import React from 'react';
import { Download, Moon, Sun, X } from 'lucide-react';
import { SamplePhoto, ThemeMode } from '../types/editor';
import { APP_VERSION } from '../version';

interface SettingsModalProps {
  isOpen: boolean;
  theme: ThemeMode;
  samples: SamplePhoto[];
  activeSampleUrl: string;
  defaultFilterIntensity: number;
  showInstallButton: boolean;
  onClose: () => void;
  onThemeChange: (theme: ThemeMode) => void;
  onPickSample: (sample: SamplePhoto) => void;
  onDefaultIntensityChange: (value: number) => void;
  onInstallPWA: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  theme,
  samples,
  activeSampleUrl,
  defaultFilterIntensity,
  showInstallButton,
  onClose,
  onThemeChange,
  onPickSample,
  onDefaultIntensityChange,
  onInstallPWA,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nastavitve"
    >
      <div
        className="flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-zinc-200/80 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#16161A] dark:text-zinc-100 sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
          <h2 className="text-base font-semibold tracking-tight">Nastavitve</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Zapri"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto p-5 pb-safe">
          {/* Theme toggle Svetlo / Temno */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Preobleka
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-all ${
                  theme === 'light'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <Sun className="h-4 w-4 text-amber-500" strokeWidth={1.9} />
                Dnevna (svetlo)
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-all ${
                  theme === 'dark'
                    ? 'bg-[#222228] text-zinc-100 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <Moon className="h-4 w-4 text-sky-400" strokeWidth={1.9} />
                Nočna (temno)
              </button>
            </div>
          </div>

          {/* Default starting filter intensity */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-500 dark:text-zinc-400">
                Začetna jakost ob izbiri filtra
              </span>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {defaultFilterIntensity}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={defaultFilterIntensity}
              onChange={(e) => onDefaultIntensityChange(Number(e.target.value))}
              className="studio-slider"
              style={{
                backgroundImage: `linear-gradient(to right, #E8722B 0%, #E8722B ${((defaultFilterIntensity - 10) / 90) * 100}%, var(--slider-track) ${((defaultFilterIntensity - 10) / 90) * 100}%, var(--slider-track) 100%)`,
                backgroundSize: '100% 3px',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
              }}
              aria-label="Začetna jakost ob izbiri filtra"
            />
          </div>

          {/* Sample photos for testing filters */}
          <div className="flex flex-col gap-2.5">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Primeri fotografij za preizkus filtrov
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {samples.map((sample) => {
                const isSelected = activeSampleUrl === sample.url;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onPickSample(sample);
                      onClose();
                    }}
                    className="group flex flex-col gap-1.5 text-left focus:outline-none"
                  >
                    <div
                      className={`aspect-[4/3] w-full overflow-hidden rounded-xl transition-all ${
                        isSelected
                          ? 'ring-2 ring-[#E8722B] ring-offset-2 ring-offset-white dark:ring-offset-[#16161A]'
                          : 'ring-1 ring-black/10 dark:ring-white/10 group-hover:ring-zinc-400'
                      }`}
                    >
                      <img
                        src={sample.url}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <span className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                      {sample.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional install action */}
          {showInstallButton && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onInstallPWA();
              }}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-sky-600/85 dark:text-sky-400/80" strokeWidth={1.8} />
              Namesti Luma na začetni zaslon
            </button>
          )}

          {/* Subtle version footer */}
          <p className="pt-1 text-center text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
            Luma by m4dj · v{APP_VERSION}
          </p>
        </div>
      </div>
    </div>
  );
};
