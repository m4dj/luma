import React, { useRef } from 'react';
import { Download, ImagePlus, X } from 'lucide-react';
import { SamplePhoto } from '../types/editor';

interface GalleryPickerModalProps {
  isOpen: boolean;
  samples: SamplePhoto[];
  activeSampleUrl: string;
  isPWAInstallable: boolean;
  onClose: () => void;
  onPickFile: (file: File) => void;
  onPickSample: (sample: SamplePhoto) => void;
  onInstallPWA: () => void;
}

export const GalleryPickerModal: React.FC<GalleryPickerModalProps> = ({
  isOpen,
  samples,
  activeSampleUrl,
  isPWAInstallable,
  onClose,
  onPickFile,
  onPickSample,
  onInstallPWA,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Odpri fotografijo"
    >
      <div
        className="w-full overflow-hidden rounded-t-3xl border border-zinc-200/80 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#16161A] dark:text-zinc-100 sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
          <h2 className="text-base font-semibold tracking-tight">Odpri fotografijo</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Zapri"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-5 p-5 pb-safe">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onPickFile(file);
                onClose();
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-20 w-full items-center justify-center gap-3 rounded-2xl border border-dashed border-[#E8722B]/60 bg-[#E8722B]/8 text-[#E8722B] hover:bg-[#E8722B]/14 transition-colors"
          >
            <ImagePlus className="h-5 w-5" />
            <span className="text-sm font-semibold">Izberi iz naprave ali galerije</span>
          </button>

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

          {isPWAInstallable && (
            <button
              type="button"
              onClick={() => {
                onInstallPWA();
                onClose();
              }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-sky-600/85 dark:text-sky-400/80" strokeWidth={1.75} />
              Namesti Luma na začetni zaslon
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
