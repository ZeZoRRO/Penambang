import React from 'react';
import { Hammer, Flame, BatteryCharging, X } from 'lucide-react';
import { CONFIG, UpgradeCost } from '../config';
import { PlayerState } from '../game/types';
import { ID_STRINGS } from '../i18n/id';
import { ItemIcon } from './ItemIcon';

interface ShopModalProps {
  player: PlayerState;
  canBuy: boolean;
  onBuy: (kind: 'pickaxe' | 'lampRadius' | 'lampFuel') => void;
  onClose: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({ player, canBuy, onBuy, onClose }) => {
  const renderTier = (
    title: string,
    icon: React.ReactNode,
    currentLevel: number,
    tiers: UpgradeCost[],
    kind: 'pickaxe' | 'lampRadius' | 'lampFuel',
    bonusPrefix: string,
    bonusSuffix: string
  ) => {
    const nextTier = tiers.find((t) => t.level === currentLevel + 1);
    const affordable =
      nextTier &&
      player.inventory.ironChunk >= nextTier.ironChunk &&
      player.inventory.tumblestone >= nextTier.tumblestone;

    return (
      <div className="flex items-center justify-between gap-4 py-3">
        <div className="flex items-start gap-3">
          <div className="pixel-inset-box mt-0.5 p-2 text-[#F4C15D]">
            {icon}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#F5E6C8]">{title}</h3>
              <span className="font-mono-num text-xs font-bold text-[#CBB796]">
                Lv.{currentLevel}/{tiers.length}
              </span>
            </div>
            {nextTier ? (
              <div className="mt-1 space-y-1 text-xs text-[#CBB796]">
                <div className="font-bold text-[#E8A838]">
                  Efek: {bonusPrefix}
                  {nextTier.bonus}
                  {bonusSuffix}
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono-num font-bold text-[#F5E6C8]">
                  <span className="inline-flex items-center gap-1">
                    <ItemIcon item="ironChunk" size={14} />
                    {nextTier.ironChunk} Iron
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ItemIcon item="tumblestone" size={14} />
                    {nextTier.tumblestone} Tumble
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-1 text-xs font-bold text-[#8FB066]">
                {ID_STRINGS.maxLevelReached}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {nextTier ? (
            <button
              type="button"
              disabled={!canBuy || !affordable}
              onClick={() => onBuy(kind)}
              className="pixel-btn-lantern font-display px-3.5 py-2 text-[11px] font-bold whitespace-nowrap"
            >
              {affordable ? ID_STRINGS.upgradeBuy : ID_STRINGS.insufficientMaterials}
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#110B07]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-modal-title"
    >
      <div className="pixel-wood-panel w-full max-w-lg p-6">
        <div className="pixel-divider mb-3 flex items-start justify-between border-b-2 pb-3">
          <div>
            <h2 id="shop-modal-title" className="font-display text-sm font-bold text-[#F4C15D]">
              {ID_STRINGS.shopTitle}
            </h2>
            <p className="mt-1 text-xs text-[#CBB796]">{ID_STRINGS.shopDesc}</p>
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

        <div className="pixel-divider mb-2 flex items-center justify-between border-b-2 pb-2.5 text-xs">
          <span className="font-bold text-[#CBB796]">Stok {player.name}:</span>
          <div className="flex items-center gap-4 font-mono-num font-bold text-[#F5E6C8]">
            <span className="inline-flex items-center gap-1.5">
              <ItemIcon item="ironChunk" size={16} />
              {player.inventory.ironChunk} {ID_STRINGS.items.ironChunk}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ItemIcon item="tumblestone" size={16} />
              {player.inventory.tumblestone} {ID_STRINGS.items.tumblestone}
            </span>
          </div>
        </div>

        <div className="divide-y-2 divide-[#3D3228]">
          {renderTier(
            ID_STRINGS.upgradePickaxe,
            <Hammer className="h-4 w-4" />,
            player.pickaxeLevel,
            CONFIG.PICKAXE_UPGRADES,
            'pickaxe',
            '+',
            ' Tambang (STR)'
          )}
          {renderTier(
            ID_STRINGS.upgradeLampRadius,
            <Flame className="h-4 w-4" />,
            player.lampRadiusLevel,
            CONFIG.LAMP_RADIUS_UPGRADES,
            'lampRadius',
            '+',
            ' Radius Dasar'
          )}
          {renderTier(
            ID_STRINGS.upgradeLampFuel,
            <BatteryCharging className="h-4 w-4" />,
            player.lampFuelLevel,
            CONFIG.LAMP_FUEL_UPGRADES,
            'lampFuel',
            '+',
            ' Maks Bahan Bakar'
          )}
        </div>

        {!canBuy && (
          <p className="mt-2 text-xs font-bold text-[#E8A838]">{ID_STRINGS.notEnoughActionsOrTurn}</p>
        )}

        <div className="pixel-divider mt-4 flex justify-end border-t-2 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn-stone px-4 py-2 text-xs font-bold whitespace-nowrap"
          >
            {ID_STRINGS.closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
