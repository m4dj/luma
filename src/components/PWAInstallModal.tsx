import React from 'react';
import { MoreVertical, Share, X } from 'lucide-react';

interface PWAInstallModalProps {
  isOpen: boolean;
  isIOS: boolean;
  isInIframe?: boolean;
  isInStandaloneHost?: boolean;
  onClose: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  isOpen,
  isIOS,
  isInIframe = false,
  isInStandaloneHost = false,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Namesti aplikacijo Luma"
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
            <img
              src="./pwa-192x192.png"
              alt="Luma"
              className="h-8 w-8 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/15"
            />
            <div>
              <h2 className="text-sm font-semibold leading-tight">Namesti Luma</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">by m4dj</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label="Zapri"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-5 text-sm text-zinc-700 dark:text-zinc-300 pb-safe">
          {isIOS ? (
            <>
              <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8722B]/15 text-xs font-semibold text-[#E8722B]">
                  1
                </span>
                <p className="leading-snug">
                  V Safariju tapni gumb <Share className="inline h-4 w-4 -mt-0.5 text-zinc-500" />{' '}
                  <strong>Deli</strong>.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8722B]/15 text-xs font-semibold text-[#E8722B]">
                  2
                </span>
                <p className="leading-snug">
                  Izberi <strong>Dodaj na začetni zaslon</strong>.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8722B]/15 text-xs font-semibold text-[#E8722B]">
                  1
                </span>
                <p className="leading-snug">
                  V Chromu na Androidu tapni meni{' '}
                  <MoreVertical className="inline h-4 w-4 -mt-0.5 text-zinc-500" /> zgoraj desno.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8722B]/15 text-xs font-semibold text-[#E8722B]">
                  2
                </span>
                <p className="leading-snug">
                  Izberi <strong>Dodaj na začetni zaslon</strong> ali <strong>Namesti aplikacijo</strong>.
                </p>
              </div>
            </>
          )}

          {(isInIframe || isInStandaloneHost) && (
            <a
              href={typeof window !== 'undefined' ? window.location.href : './'}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 flex h-10 w-full items-center justify-center rounded-xl bg-[#E8722B] text-xs font-semibold text-white hover:bg-[#D4611D] transition-colors"
            >
              Odpri Luma v brskalniku za namestitev
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            className="mt-1 h-10 w-full rounded-xl bg-zinc-900 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white transition-colors"
          >
            Razumem
          </button>
        </div>
      </div>
    </div>
  );
};
