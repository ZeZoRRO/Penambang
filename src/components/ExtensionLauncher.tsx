import React from 'react';
import { Maximize2, X } from 'lucide-react';
import { ID_STRINGS } from '../i18n/id';

interface ExtensionLauncherProps {
  compact?: boolean;
  isClosedNotice?: boolean;
  onOpen: () => void;
  onClose: () => void;
}

export const ExtensionLauncher: React.FC<ExtensionLauncherProps> = ({
  compact = false,
  isClosedNotice = false,
  onOpen,
  onClose,
}) => {
  return (
    <div
      className={`cave-wall-bg flex h-full w-full items-center justify-center ${
        compact ? 'p-2.5' : 'p-3 sm:p-6'
      }`}
    >
      <div
        className={`pixel-wood-panel flex w-full flex-col items-center text-center ${
          compact ? 'max-w-[316px] gap-3 p-3.5' : 'max-w-[316px] gap-3.5 p-4 sm:max-w-sm sm:gap-5 sm:p-6'
        }`}
      >
        <div className="flex flex-col items-center gap-2">
          <img
            src="/icon.svg"
            alt={ID_STRINGS.appTitle}
            className={`${compact ? 'h-10 w-10' : 'h-10 w-10 sm:h-14 sm:w-14'} select-none`}
            style={{ imageRendering: 'pixelated' }}
          />
          <div>
            <h1 className={`font-display font-bold text-[#F4C15D] ${compact ? 'text-sm' : 'text-sm sm:text-lg'}`}>
              {ID_STRINGS.appTitle}
            </h1>
            <p className={`mt-1 text-[#CBB796] ${compact ? 'text-[11px] leading-snug' : 'text-[11px] leading-snug sm:text-xs'}`}>
              {isClosedNotice
                ? ID_STRINGS.extensionClosedNotice
                : ID_STRINGS.extensionLauncherSubtitle}
            </p>
          </div>
        </div>

        <div className="flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={onOpen}
            className="pixel-btn-lantern font-display inline-flex w-full items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5 shrink-0" />
            <span>{ID_STRINGS.extensionOpenBtn}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn-rust inline-flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-bold whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5 shrink-0" />
            <span>{ID_STRINGS.extensionCloseBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
