import React from 'react';
import { FileDown, Hammer, Flame, Share2, Wrench } from 'lucide-react';
import { CONFIG } from '../config';
import {
  getLampRadiusBonus,
  getLightRadius,
  getMiningLevel,
  getPickaxeBonus,
  getPlayerMaxFuel,
} from '../game/engine';
import { GameSettings, ItemId, PlayerState } from '../game/types';
import { ID_STRINGS } from '../i18n/id';
import { ItemIcon } from './ItemIcon';

interface InventoryPanelProps {
  player: PlayerState | null;
  floorNumber: number;
  settings: GameSettings;
  canEditModifiers: boolean;
  adjacentPeerCount?: number;
  onChangeModifier: (playerId: string, field: 'strMod' | 'invMod', value: number) => void;
  onOpenImport: () => void;
  onOpenShop: () => void;
  onOpenShare: () => void;
}

const ITEMS: ItemId[] = [
  'tumblestone',
  'ironChunk',
  'shardBiru',
  'shardKuning',
  'shardMerah',
  'shardHijau',
];

export const InventoryPanel: React.FC<InventoryPanelProps> = ({
  player,
  floorNumber,
  settings,
  canEditModifiers,
  adjacentPeerCount = 0,
  onChangeModifier,
  onOpenImport,
  onOpenShop,
  onOpenShare,
}) => {
  if (!player) {
    return (
      <aside className="pixel-wood-panel flex h-full items-center justify-center p-4 text-xs text-[#CBB796]">
        Memuat pemain...
      </aside>
    );
  }

  const miningLvl = getMiningLevel(player.stonesBroken);
  const maxFuel = getPlayerMaxFuel(player, settings);
  const lightRadius = getLightRadius(player, floorNumber, settings);
  const pickaxeBonus = getPickaxeBonus(player.pickaxeLevel);
  const radiusBonus = getLampRadiusBonus(player.lampRadiusLevel);

  return (
    <aside className="pixel-wood-panel flex h-full flex-col p-4">
      <div className="pixel-divider mb-3 flex items-center justify-between border-b-2 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-block h-3 w-3 shrink-0 border border-[#110B07]"
            style={{ backgroundColor: player.color }}
          />
          <h2 className="font-display truncate text-xs font-bold text-[#F4C15D]">
            {player.name}
          </h2>
        </div>
        <span className="font-mono-num text-xs font-bold text-[#CBB796] whitespace-nowrap">
          Lv.{miningLvl}
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {/* Equipment & Stats Summary */}
        <div className="pixel-divider grid grid-cols-2 gap-x-3 gap-y-2 border-b-2 pb-3 text-xs">
          <div>
            <div className="text-[11px] text-[#CBB796]">{ID_STRINGS.stonesBrokenLabel}</div>
            <div className="font-mono-num font-bold text-[#F5E6C8]">{player.stonesBroken}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#CBB796]">{ID_STRINGS.lightRadiusLabel}</div>
            <div className="font-mono-num font-bold text-[#F5E6C8] whitespace-nowrap">
              {lightRadius.toFixed(1)} ({Math.round(lightRadius * 5)} ft)
            </div>
          </div>
          <div>
            <div className="inline-flex items-center gap-1 text-[11px] text-[#CBB796]">
              <Hammer className="h-3 w-3 text-[#C47A3A]" />
              {ID_STRINGS.pickaxeLabel}
            </div>
            <div className="font-mono-num font-bold text-[#F4C15D] whitespace-nowrap">
              +{pickaxeBonus} STR
            </div>
          </div>
          <div>
            <div className="inline-flex items-center gap-1 text-[11px] text-[#CBB796]">
              <Flame className="h-3 w-3 text-[#E8A838]" />
              Lentera
            </div>
            <div className="font-mono-num font-bold text-[#F4C15D] whitespace-nowrap">
              +{radiusBonus}R · {maxFuel}F
            </div>
          </div>
        </div>

        {/* Modifiers (-5 to +10) */}
        <div className="pixel-divider border-b-2 pb-3">
          <div className="mb-1.5 text-[11px] font-bold text-[#CBB796]">
            {ID_STRINGS.modifiersTitle}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="mod-str-input"
                className="mb-0.5 block text-[11px] font-bold text-[#F5E6C8]"
              >
                {ID_STRINGS.strModifier} ({CONFIG.MODIFIER_MIN}..+{CONFIG.MODIFIER_MAX})
              </label>
              <input
                id="mod-str-input"
                type="number"
                min={CONFIG.MODIFIER_MIN}
                max={CONFIG.MODIFIER_MAX}
                disabled={!canEditModifiers}
                value={player.strMod}
                onChange={(e) =>
                  onChangeModifier(player.id, 'strMod', Number(e.target.value))
                }
                className="pixel-input font-mono-num w-full px-2 py-1 text-xs font-bold"
              />
            </div>
            <div>
              <label
                htmlFor="mod-inv-input"
                className="mb-0.5 block text-[11px] font-bold text-[#F5E6C8]"
              >
                {ID_STRINGS.invModifier} ({CONFIG.MODIFIER_MIN}..+{CONFIG.MODIFIER_MAX})
              </label>
              <input
                id="mod-inv-input"
                type="number"
                min={CONFIG.MODIFIER_MIN}
                max={CONFIG.MODIFIER_MAX}
                disabled={!canEditModifiers}
                value={player.invMod}
                onChange={(e) =>
                  onChangeModifier(player.id, 'invMod', Number(e.target.value))
                }
                className="pixel-input font-mono-num w-full px-2 py-1 text-xs font-bold"
              />
            </div>
          </div>
        </div>

        {/* Inventory Slots */}
        <div>
          <h3 className="font-display mb-1.5 text-[11px] font-bold text-[#CBB796]">
            {ID_STRINGS.inventoryTitle}
          </h3>
          <div className="pixel-inset-box divide-y divide-[#3D3228]">
            {ITEMS.map((itemKey) => (
              <div
                key={itemKey}
                className="flex items-center justify-between px-2.5 py-1.5 text-xs"
              >
                <span className="inline-flex items-center gap-2 text-[#F5E6C8]">
                  <ItemIcon item={itemKey} size={16} />
                  <span>{ID_STRINGS.items[itemKey]}</span>
                </span>
                <span className="font-mono-num font-bold text-[#F4C15D]">
                  {player.inventory[itemKey]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bengkel, Share & Import Wooden/Stone Plates */}
      <div className="pixel-divider mt-3 space-y-2 border-t-2 pt-3">
        <button
          type="button"
          onClick={onOpenShop}
          className="pixel-btn-lantern font-display inline-flex w-full items-center justify-center gap-2 px-3 py-2 text-[11px] font-bold whitespace-nowrap"
        >
          <Wrench className="h-3.5 w-3.5" />
          {ID_STRINGS.actionItemShop}
        </button>

        <button
          type="button"
          onClick={onOpenShare}
          className="pixel-btn-wood inline-flex w-full items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold whitespace-nowrap"
        >
          <Share2 className="h-3.5 w-3.5 text-[#F4C15D]" />
          <span>{ID_STRINGS.shareBtn}</span>
          {adjacentPeerCount > 0 && (
            <span className="font-mono-num text-[11px] text-[#8FB066]">
              · {adjacentPeerCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenImport}
          className="pixel-btn-stone inline-flex w-full items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold whitespace-nowrap"
        >
          <FileDown className="h-3.5 w-3.5 text-[#C47A3A]" />
          {ID_STRINGS.importPoke5e}
        </button>
      </div>
    </aside>
  );
};
