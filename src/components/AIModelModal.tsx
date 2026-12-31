import React from 'react';
import { Download, Sparkles, X } from 'lucide-react';

interface AIModelModalProps {
  isOpen: boolean;
  onConfirmDownload: () => void;
  onUseManualFocus: () => void;
}

export const AIModelModal: React.FC<AIModelModalProps> = ({
  isOpen,
  onConfirmDownload,
  onUseManualFocus,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onUseManualFocus}
      role="dialog"
      aria-modal="true"
      aria-label="Prenos AI modela"
    >
      <div
        className="w-full overflow-hidden rounded-t-3xl border border-zinc-200/80 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#16161A] dark:text-zinc-100 sm:max-w-sm sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between border-b border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E8722B]/12 text-[#E8722B]">
              <Sparkles className="h-4.5 w-4.5" strokeWidth={1.9} />
            </div>
            <div>
              <h2 className="text-sm font-semibold leading-tight">AI zaznava osebe</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Enkratni prenos modela</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onUseManualFocus}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Zapri"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5 text-sm text-zinc-700 dark:text-zinc-300 pb-safe">
          <p className="text-[13px] leading-relaxed">
            Za natančno zaznavo silhuete osebe in zameglitev <strong>samo ozadja</strong> mora
            Luma enkrat s spleta prenesti brezplačen model (približno <strong>2–3 MB</strong>).
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Po prenosu se model shrani v brskalnik in vsa obdelava poteka lokalno na tvoji
            napravi — fotografije se nikamor ne pošiljajo.
          </p>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={onConfirmDownload}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E8722B] text-xs font-semibold text-white hover:bg-[#D4611D] transition-colors"
            >
              <Download className="h-4 w-4" strokeWidth={2} />
              Prenesi model (pribl. 2–3 MB)
            </button>
            <button
              type="button"
              onClick={onUseManualFocus}
              className="flex h-10 w-full items-center justify-center rounded-xl bg-zinc-100 text-xs font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 transition-colors"
            >
              Ne zdaj (ročni fokus)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
