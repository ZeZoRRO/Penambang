import React, { useState } from 'react';
import { X } from 'lucide-react';
import { parseCharacterImport } from '../game/engine';
import { ID_STRINGS } from '../i18n/id';

interface ImportModalProps {
  onClose: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({ onClose }) => {
  const [rawText, setRawText] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = parseCharacterImport(rawText);
    setStatusMessage(res.message);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#110B07]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="pixel-wood-panel w-full max-w-md p-6">
        <div className="pixel-divider mb-3 flex items-center justify-between border-b-2 pb-3">
          <h2 id="import-modal-title" className="font-display text-sm font-bold text-[#F4C15D]">
            {ID_STRINGS.importModalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={ID_STRINGS.closeBtn}
            className="pixel-btn-stone p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="poke5e-paste" className="mb-1 block text-xs font-bold text-[#CBB796]">
              JSON / Teks Karakter
            </label>
            <textarea
              id="poke5e-paste"
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={ID_STRINGS.importPlaceholder}
              className="pixel-input w-full p-2.5 text-sm placeholder-[#8E765B]"
            />
          </div>

          {statusMessage && (
            <div
              role="alert"
              className="pixel-inset-box px-3 py-2 text-sm font-bold text-[#F4C15D]"
            >
              {statusMessage}
            </div>
          )}

          <div className="pixel-divider flex justify-end gap-2 border-t-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn-stone shrink-0 px-4 py-2 text-xs font-bold whitespace-nowrap"
            >
              {ID_STRINGS.closeBtn}
            </button>
            <button
              type="submit"
              className="pixel-btn-lantern font-display shrink-0 px-4 py-2 text-xs font-bold whitespace-nowrap"
            >
              {ID_STRINGS.importSubmit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
