import React, { useState } from 'react';
import { Check, Copy, RotateCcw, X } from 'lucide-react';
import { formatSessionSummaryText, getMiningLevel } from '../game/engine';
import { ItemId, MiningGameState } from '../game/types';
import { ID_STRINGS } from '../i18n/id';
import { ItemIcon } from './ItemIcon';

interface SessionSummaryProps {
  state: MiningGameState;
  isGm: boolean;
  onStartNewSession: () => void;
  onReturnToGame: () => void;
  onCloseWindow?: () => void;
}

const ITEM_ORDER: ItemId[] = [
  'tumblestone',
  'ironChunk',
  'shardBiru',
  'shardKuning',
  'shardMerah',
  'shardHijau',
];

export const SessionSummary: React.FC<SessionSummaryProps> = ({
  state,
  isGm,
  onStartNewSession,
  onReturnToGame,
  onCloseWindow,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = formatSessionSummaryText(state);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="cave-wall-bg flex h-full w-full items-center justify-center overflow-y-auto p-6">
      <div className="pixel-wood-panel w-full max-w-4xl p-6">
        <div className="pixel-divider mb-5 flex flex-wrap items-start justify-between gap-4 border-b-2 pb-4">
          <div>
            <h1 className="font-display text-lg font-bold text-[#F4C15D]">
              {ID_STRINGS.sessionSummaryTitle}
            </h1>
            <p className="mt-1 text-sm text-[#CBB796]">
              {ID_STRINGS.sessionSummarySubtitle} · {ID_STRINGS.floorLabel}{' '}
              <span className="font-mono-num font-bold text-[#F5E6C8]">{state.floorNumber}</span> ·{' '}
              {ID_STRINGS.checkpointLabel}{' '}
              <span className="font-mono-num font-bold text-[#F5E6C8]">{state.checkpointFloor}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="pixel-btn-lantern font-display inline-flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? ID_STRINGS.copiedSuccess : ID_STRINGS.copySummaryBtn}
            </button>
            {onCloseWindow && (
              <button
                type="button"
                onClick={onCloseWindow}
                aria-label={ID_STRINGS.extensionCloseWindowLabel}
                className="pixel-btn-rust inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold whitespace-nowrap"
              >
                <X className="h-4 w-4" />
                <span>{ID_STRINGS.extensionCloseBtn}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {state.turnOrder.map((id) => {
            const p = state.players[id];
            if (!p || p.role === 'GM') return null;
            const lvl = getMiningLevel(p.stonesBroken);
            return (
              <div key={id} className="pixel-inset-box p-4">
                <div className="mb-2.5 flex items-center justify-between border-b border-[#3D3228] pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 border border-[#110B07]"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="font-bold text-[#F5E6C8]">{p.name}</span>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[#E8A838]">
                    Lv.{lvl} · {p.stonesBroken} batu
                  </span>
                </div>
                <div className="divide-y divide-[#3D3228] text-xs">
                  {ITEM_ORDER.map((itemKey) => (
                    <div
                      key={itemKey}
                      className="flex items-center justify-between py-1.5"
                    >
                      <span className="inline-flex items-center gap-2 text-[#F5E6C8]">
                        <ItemIcon item={itemKey} size={15} />
                        <span>{ID_STRINGS.items[itemKey]}</span>
                      </span>
                      <span className="font-mono-num font-bold text-[#F4C15D]">
                        {p.inventory[itemKey]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="pixel-divider mt-6 flex flex-wrap justify-end gap-3 border-t-2 pt-4">
          {isGm && (
            <>
              <button
                type="button"
                onClick={onReturnToGame}
                className="pixel-btn-stone px-4 py-2 text-xs font-bold whitespace-nowrap"
              >
                {ID_STRINGS.returnToGameBtn}
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onStartNewSession}
                className="pixel-btn-moss font-display inline-flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                {ID_STRINGS.newSessionBtn}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
