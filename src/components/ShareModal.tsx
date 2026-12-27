import React, { useEffect, useState } from 'react';
import { Flame, Send, Users, X } from 'lucide-react';
import { getPlayerMaxFuel } from '../game/engine';
import { GameSettings, ItemId, PlayerState } from '../game/types';
import { ID_STRINGS } from '../i18n/id';
import { ItemIcon } from './ItemIcon';

interface ShareModalProps {
  sender: PlayerState;
  adjacentPeers: PlayerState[];
  settings: GameSettings;
  canShare: boolean;
  onShare: (
    targetId: string,
    resource: 'fuel' | ItemId,
    amount: number
  ) => void;
  onClose: () => void;
}

const SHARE_ITEMS: ItemId[] = [
  'tumblestone',
  'ironChunk',
  'shardBiru',
  'shardKuning',
  'shardMerah',
  'shardHijau',
];

export const ShareModal: React.FC<ShareModalProps> = ({
  sender,
  adjacentPeers,
  settings,
  canShare,
  onShare,
  onClose,
}) => {
  const [targetId, setTargetId] = useState<string>(adjacentPeers[0]?.id ?? '');
  const [resource, setResource] = useState<'fuel' | ItemId>('fuel');
  const [amount, setAmount] = useState<number>(1);

  useEffect(() => {
    if (adjacentPeers.length > 0 && !adjacentPeers.some((p) => p.id === targetId)) {
      setTargetId(adjacentPeers[0].id);
    }
  }, [adjacentPeers, targetId]);

  const target = adjacentPeers.find((p) => p.id === targetId) ?? null;

  const maxAmount = (() => {
    if (!target) return 0;
    if (resource === 'fuel') {
      const targetMax = getPlayerMaxFuel(target, settings);
      return Math.max(0, Math.min(sender.fuel - 1, targetMax - target.fuel));
    }
    return sender.inventory[resource];
  })();

  const safeAmount = maxAmount > 0 ? Math.max(1, Math.min(amount, maxAmount)) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#110B07]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="pixel-wood-panel w-full max-w-md p-6">
        <div className="pixel-divider mb-3 flex items-start justify-between border-b-2 pb-3">
          <div>
            <h2 id="share-modal-title" className="font-display text-sm font-bold text-[#F4C15D]">
              {ID_STRINGS.shareModalTitle}
            </h2>
            <p className="mt-1 text-xs text-[#CBB796]">{ID_STRINGS.shareDesc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ID_STRINGS.closeBtn}
            className="pixel-btn-stone p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {adjacentPeers.length === 0 ? (
          <div className="pixel-inset-box px-4 py-6 text-center text-xs text-[#CBB796]">
            <Users className="mx-auto mb-2 h-5 w-5 text-[#E8A838]" />
            <p>{ID_STRINGS.shareNoAdjacent}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Target teammate */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[#CBB796]">
                {ID_STRINGS.shareTargetLabel}
              </span>
              <div className="flex flex-wrap gap-2">
                {adjacentPeers.map((peer) => {
                  const selected = peer.id === targetId;
                  return (
                    <button
                      key={peer.id}
                      type="button"
                      onClick={() => setTargetId(peer.id)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-bold ${
                        selected ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                      }`}
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 border border-[#110B07]"
                        style={{ backgroundColor: peer.color }}
                      />
                      <span>{peer.name}</span>
                      <span className="font-mono-num text-[11px] opacity-85">
                        ({peer.fuel}F)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resource selection */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[#CBB796]">
                {ID_STRINGS.shareResourceLabel}
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResource('fuel');
                    setAmount(1);
                  }}
                  className={`flex items-center justify-between px-2.5 py-2 text-xs font-bold ${
                    resource === 'fuel' ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Flame className="h-3.5 w-3.5 shrink-0" />
                    <span>{ID_STRINGS.shareFuelOption}</span>
                  </span>
                  <span className="font-mono-num">{sender.fuel}</span>
                </button>

                {SHARE_ITEMS.map((itemKey) => (
                  <button
                    key={itemKey}
                    type="button"
                    onClick={() => {
                      setResource(itemKey);
                      setAmount(1);
                    }}
                    className={`flex items-center justify-between px-2.5 py-2 text-xs font-bold ${
                      resource === itemKey ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <ItemIcon item={itemKey} size={14} />
                      <span className="truncate">{ID_STRINGS.items[itemKey]}</span>
                    </span>
                    <span className="font-mono-num">{sender.inventory[itemKey]}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Quantity */}
            <div className="pixel-divider flex items-center justify-between border-t-2 pt-3">
              <label htmlFor="share-amount-input" className="text-xs font-bold text-[#CBB796]">
                {ID_STRINGS.shareAmountLabel} (maks {maxAmount})
              </label>
              <input
                id="share-amount-input"
                type="number"
                min={maxAmount > 0 ? 1 : 0}
                max={maxAmount}
                disabled={maxAmount <= 0}
                value={safeAmount}
                onChange={(e) => setAmount(Math.max(1, Number(e.target.value)))}
                className="pixel-input font-mono-num w-20 px-2.5 py-1 text-right text-sm font-bold"
              />
            </div>

            {!canShare && (
              <p className="text-xs font-bold text-[#E8A838]">{ID_STRINGS.notEnoughActionsOrTurn}</p>
            )}
          </div>
        )}

        <div className="pixel-divider mt-5 flex justify-end gap-2 border-t-2 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn-stone px-4 py-2 text-xs font-bold"
          >
            {ID_STRINGS.closeBtn}
          </button>
          {adjacentPeers.length > 0 && (
            <button
              type="button"
              disabled={!canShare || !target || safeAmount <= 0}
              onClick={() => {
                if (target && safeAmount > 0) {
                  onShare(target.id, resource, safeAmount);
                }
              }}
              className="pixel-btn-lantern font-display inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold"
            >
              <Send className="h-3.5 w-3.5" />
              {ID_STRINGS.shareSendBtn}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
