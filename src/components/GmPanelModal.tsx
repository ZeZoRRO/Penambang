import React, { useState } from 'react';
import { ArrowDownCircle, BarChart3, Check, Copy, DoorOpen, Eye, EyeOff, Minus, Plus, RotateCcw, SkipForward, UserPlus, X } from 'lucide-react';
import { CONFIG, DropRateConfig } from '../config';
import { clampModifier, getPlayerMaxFuel } from '../game/engine';
import { GameSettings, ItemId, MiningGameState } from '../game/types';
import { ID_STRINGS } from '../i18n/id';
import { ItemIcon } from './ItemIcon';

interface GmPanelModalProps {
  state: MiningGameState;
  stairsRevealed?: boolean;
  hasStairsHint?: boolean;
  gmShowHp: boolean;
  onToggleHpOverlay: () => void;
  onUpdateSettings: (nextSettings: GameSettings) => void;
  onApproveStairs: () => void;
  onDescendFloor: (targetFloor: number) => void;
  onResetFloor: () => void;
  onSyncParty: () => string;
  onEndSession: () => void;
  onReturnToLobby: () => void;
  onUpdatePlayer: (
    playerId: string,
    patch: { fuel?: number; strMod?: number; invMod?: number; roundEnded?: boolean }
  ) => void;
  onAdjustItem: (playerId: string, item: ItemId, delta: number) => void;
  onOpenDropSim?: () => void;
  onEndActiveTurn?: () => void;
  onClose: () => void;
}

const ITEMS: ItemId[] = [
  'tumblestone',
  'ironChunk',
  'shardBiru',
  'shardKuning',
  'shardMerah',
  'shardHijau',
];

const DROP_KEYS: Array<{ key: keyof DropRateConfig; label: string }> = [
  { key: 'tumblestone', label: ID_STRINGS.items.tumblestone },
  { key: 'ironChunk', label: ID_STRINGS.items.ironChunk },
  { key: 'shardBiru', label: ID_STRINGS.items.shardBiru },
  { key: 'shardKuning', label: ID_STRINGS.items.shardKuning },
  { key: 'shardMerah', label: ID_STRINGS.items.shardMerah },
  { key: 'shardHijau', label: ID_STRINGS.items.shardHijau },
  { key: 'nothing', label: 'Kosong' },
];

export const GmPanelModal: React.FC<GmPanelModalProps> = ({
  state,
  stairsRevealed,
  hasStairsHint = false,
  gmShowHp,
  onToggleHpOverlay,
  onUpdateSettings,
  onApproveStairs,
  onDescendFloor,
  onResetFloor,
  onSyncParty,
  onEndSession,
  onReturnToLobby,
  onUpdatePlayer,
  onAdjustItem,
  onOpenDropSim,
  onEndActiveTurn,
  onClose,
}) => {
  const [tab, setTab] = useState<'rules' | 'drops' | 'players'>('rules');
  const stairsFound = stairsRevealed ?? state.stairsRevealed;
  const activePlayer = state.activePlayerId ? state.players[state.activePlayerId] ?? null : null;
  const [draftSettings, setDraftSettings] = useState<GameSettings>(() => ({
    ...state.settings,
    normalDropRates: { ...state.settings.normalDropRates },
    hardDropRates: { ...state.settings.hardDropRates },
  }));
  const [jumpFloor, setJumpFloor] = useState<number>(state.floorNumber);
  const [codeCopied, setCodeCopied] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string>('');

  const sumRates = (cfg: DropRateConfig) =>
    Object.values(cfg).reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);

  const normalSum = sumRates(draftSettings.normalDropRates);
  const hardSum = sumRates(draftSettings.hardDropRates);
  const dropsValid = normalSum === 100 && hardSum === 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#110B07]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gm-modal-title"
    >
      <div className="pixel-wood-panel flex max-h-[88vh] w-full max-w-3xl flex-col">
        <div className="pixel-divider flex items-center justify-between border-b-2 px-6 py-4">
          <h2 id="gm-modal-title" className="font-display text-sm font-bold text-[#F4C15D]">
            {ID_STRINGS.gmPanelTitle}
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

        {/* Wooden Folder Tabs */}
        <div className="pixel-divider flex gap-2 border-b-2 bg-[#1A120B] px-6 py-2">
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`font-display px-3.5 py-1.5 text-[11px] font-bold whitespace-nowrap ${
              tab === 'rules' ? 'pixel-btn-lantern' : 'pixel-btn-stone'
            }`}
          >
            {ID_STRINGS.gmRulesTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('drops')}
            className={`font-display px-3.5 py-1.5 text-[11px] font-bold whitespace-nowrap ${
              tab === 'drops' ? 'pixel-btn-lantern' : 'pixel-btn-stone'
            }`}
          >
            {ID_STRINGS.gmDropsTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('players')}
            className={`font-display px-3.5 py-1.5 text-[11px] font-bold whitespace-nowrap ${
              tab === 'players' ? 'pixel-btn-lantern' : 'pixel-btn-stone'
            }`}
          >
            {ID_STRINGS.gmPlayersTab}
          </button>
        </div>

        {stairsFound && (
          <div className="pixel-divider flex flex-wrap items-center justify-between gap-3 border-b-2 bg-[#2C1E14] px-6 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <ArrowDownCircle className="h-4 w-4 shrink-0 text-[#F4C15D]" />
              <div className="min-w-0">
                <p className="font-display text-xs font-bold text-[#F4C15D]">
                  {ID_STRINGS.stairsRevealed}
                </p>
                <p className="text-[11px] text-[#CBB796]">
                  {state.stairsApproved
                    ? ID_STRINGS.gmStairsStatusApproved
                    : ID_STRINGS.gmStairsStatusReady}
                </p>
              </div>
            </div>
            {!state.stairsApproved ? (
              <button
                type="button"
                onClick={onApproveStairs}
                className="pixel-btn-moss font-display inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap"
              >
                <ArrowDownCircle className="h-3.5 w-3.5" />
                {ID_STRINGS.gmApproveStairs}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDescendFloor(state.floorNumber + 1)}
                className="pixel-btn-lantern font-display inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap"
              >
                <ArrowDownCircle className="h-3.5 w-3.5" />
                {ID_STRINGS.gmStairsDescendNowBtn} {state.floorNumber + 1}
              </button>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {tab === 'rules' && (
            <div className="space-y-5">
              {/* Active Room Code Strip */}
              <div className="pixel-divider flex flex-wrap items-center justify-between gap-3 border-b-2 pb-4">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-[#CBB796]">{ID_STRINGS.roomCodeLabel}:</span>
                  <span className="font-mono-num text-sm font-bold tracking-widest text-[#F4C15D]">
                    {state.roomCode || '-'}
                  </span>
                  {state.roomCode && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(state.roomCode);
                        } catch {
                          // Ignore clipboard restriction
                        }
                        setCodeCopied(true);
                        setTimeout(() => setCodeCopied(false), 1500);
                      }}
                      className="pixel-btn-stone inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold"
                    >
                      {codeCopied ? (
                        <Check className="h-3 w-3 text-[#8FB066]" />
                      ) : (
                        <Copy className="h-3 w-3 text-[#CBB796]" />
                      )}
                      {codeCopied ? ID_STRINGS.roomCodeCopied : ID_STRINGS.roomCodeCopyBtn}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onReturnToLobby}
                  className="pixel-btn-wood inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold"
                >
                  <DoorOpen className="h-3.5 w-3.5 text-[#F4C15D]" />
                  {ID_STRINGS.gmReturnToLobby}
                </button>
              </div>

              {/* Quick Floor & Session Controls */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onToggleHpOverlay}
                  className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold ${
                    gmShowHp ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                  }`}
                >
                  {gmShowHp ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {gmShowHp ? ID_STRINGS.gmHideHpOverlay : ID_STRINGS.gmToggleHpOverlay}
                </button>

                <button
                  type="button"
                  onClick={onResetFloor}
                  className="pixel-btn-wood inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold"
                >
                  <RotateCcw className="h-4 w-4 text-[#F4C15D]" />
                  {ID_STRINGS.gmResetFloor} ({state.floorNumber})
                </button>

                {!stairsFound && (
                  <button
                    type="button"
                    disabled
                    onClick={onApproveStairs}
                    className="pixel-btn-moss inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold"
                  >
                    <ArrowDownCircle className="h-4 w-4" />
                    {ID_STRINGS.gmApproveStairs}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onEndSession}
                  className={`pixel-btn-rust px-3 py-2.5 text-xs font-bold ${
                    stairsFound ? 'sm:col-span-2' : ''
                  }`}
                >
                  {ID_STRINGS.gmEndSession}
                </button>

                {onEndActiveTurn && (
                  <button
                    type="button"
                    disabled={!activePlayer || state.sessionPhase !== 'playing'}
                    onClick={onEndActiveTurn}
                    className="pixel-btn-lantern font-display inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold sm:col-span-2"
                  >
                    <SkipForward className="h-4 w-4" />
                    <span>
                      {activePlayer
                        ? `${ID_STRINGS.gmEndActiveTurnBtn} (${activePlayer.name})`
                        : ID_STRINGS.gmEndActiveTurnBtn}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const msg = onSyncParty();
                    setSyncNotice(msg);
                  }}
                  className="pixel-btn-stone inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold sm:col-span-2"
                >
                  <UserPlus className="h-4 w-4 text-[#E8A838]" />
                  {ID_STRINGS.gmSyncPartyBtn}
                </button>
              </div>

              {!stairsFound && (
                <p className="pixel-inset-box px-3 py-2 text-xs text-[#CBB796]">
                  {hasStairsHint
                    ? ID_STRINGS.gmStairsStatusHintFound
                    : ID_STRINGS.gmStairsStatusHidden}
                </p>
              )}

              <p className="pixel-inset-box px-3 py-2 text-xs text-[#CBB796]">
                {ID_STRINGS.gmEndTurnHint}
              </p>

              {syncNotice && (
                <p className="pixel-inset-box px-3 py-2 text-xs font-bold text-[#8FB066]">
                  {syncNotice}
                </p>
              )}

              {/* Jump Floor */}
              <div className="pixel-divider flex flex-wrap items-end gap-3 border-y-2 py-3.5">
                <div>
                  <label htmlFor="gm-jump-floor" className="mb-1 block text-xs font-bold text-[#CBB796]">
                    {ID_STRINGS.gmJumpToFloor}
                  </label>
                  <input
                    id="gm-jump-floor"
                    type="number"
                    min={1}
                    max={99}
                    value={jumpFloor}
                    onChange={(e) => setJumpFloor(Math.max(1, Number(e.target.value)))}
                    className="pixel-input font-mono-num w-24 px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onDescendFloor(jumpFloor)}
                  className="pixel-btn-lantern font-display px-4 py-2 text-xs font-bold"
                >
                  Pindah Lantai
                </button>
              </div>

              {/* Editable Game Rules */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="gm-dc" className="mb-1 block text-xs font-bold text-[#CBB796]">
                    {ID_STRINGS.gmEditDc}
                  </label>
                  <input
                    id="gm-dc"
                    type="number"
                    min={1}
                    max={30}
                    value={draftSettings.investigationDc}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        investigationDc: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="pixel-input font-mono-num w-full px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label htmlFor="gm-move" className="mb-1 block text-xs font-bold text-[#CBB796]">
                    {ID_STRINGS.gmEditMove}
                  </label>
                  <input
                    id="gm-move"
                    type="number"
                    min={1}
                    max={20}
                    value={draftSettings.movePerTurn}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        movePerTurn: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="pixel-input font-mono-num w-full px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label htmlFor="gm-fuel" className="mb-1 block text-xs font-bold text-[#CBB796]">
                    {ID_STRINGS.gmEditBaseFuel}
                  </label>
                  <input
                    id="gm-fuel"
                    type="number"
                    min={5}
                    max={60}
                    value={draftSettings.baseFuel}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        baseFuel: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="pixel-input font-mono-num w-full px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
                <div>
                  <label htmlFor="gm-start-floor" className="mb-1 block text-xs font-bold text-[#CBB796]">
                    {ID_STRINGS.gmEditStartingFloor}
                  </label>
                  <input
                    id="gm-start-floor"
                    type="number"
                    min={1}
                    max={99}
                    value={draftSettings.startingFloor}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        startingFloor: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="pixel-input font-mono-num w-full px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'drops' && (
            <div className="space-y-4">
              {onOpenDropSim && (
                <div className="pixel-inset-box flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <p className="min-w-0 flex-1 text-xs text-[#CBB796]">
                    {ID_STRINGS.simSubtitle}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenDropSim}
                    className="pixel-btn-lantern font-display inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs font-bold whitespace-nowrap"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>{ID_STRINGS.devSimulateDrops}</span>
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {(['normalDropRates', 'hardDropRates'] as const).map((tableKey) => {
                const table = draftSettings[tableKey];
                const sum = sumRates(table);
                return (
                  <div key={tableKey} className="pixel-inset-box p-4">
                    <div className="mb-3 flex items-center justify-between border-b border-[#3D3228] pb-2">
                      <h3 className="text-sm font-bold text-[#F5E6C8]">
                        {tableKey === 'normalDropRates'
                          ? ID_STRINGS.gmNormalDropRates
                          : ID_STRINGS.gmHardDropRates}
                      </h3>
                      <span
                        className={`font-mono-num text-xs font-bold ${
                          sum === 100 ? 'text-[#8FB066]' : 'text-[#D4745A]'
                        }`}
                      >
                        Total: {sum}%
                      </span>
                    </div>
                    <div className="space-y-2">
                      {DROP_KEYS.map((dk) => (
                        <div key={dk.key} className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`${tableKey}-${dk.key}`}
                            className="text-xs font-medium text-[#F5E6C8]"
                          >
                            {dk.label}
                          </label>
                          <input
                            id={`${tableKey}-${dk.key}`}
                            type="number"
                            min={0}
                            max={100}
                            value={table[dk.key]}
                            onChange={(e) =>
                              setDraftSettings({
                                ...draftSettings,
                                [tableKey]: {
                                  ...table,
                                  [dk.key]: Math.max(0, Number(e.target.value)),
                                },
                              })
                            }
                            className="pixel-input font-mono-num w-20 px-2 py-1 text-right text-xs font-bold"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}

          {tab === 'players' && (
            <div className="divide-y-2 divide-[#3D3228]">
              {state.turnOrder.map((pid) => {
                const p = state.players[pid];
                if (!p || p.role === 'GM') return null;
                const maxFuel = getPlayerMaxFuel(p, state.settings);
                return (
                  <div key={pid} className="py-4 first:pt-0 last:pb-0">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-3 w-3 border border-[#110B07]"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="font-display text-xs font-bold text-[#F4C15D]">{p.name}</span>
                        {pid === state.activePlayerId && onEndActiveTurn && (
                          <button
                            type="button"
                            onClick={onEndActiveTurn}
                            className="pixel-btn-lantern ml-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"
                          >
                            <SkipForward className="h-3 w-3" />
                            <span>{ID_STRINGS.gmEndActiveTurnBtn}</span>
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <label className="inline-flex items-center gap-1.5 font-bold text-[#CBB796]">
                          {ID_STRINGS.gmPlayerFuel}
                          <input
                            type="number"
                            min={0}
                            max={maxFuel}
                            value={p.fuel}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(maxFuel, Number(e.target.value)));
                              onUpdatePlayer(pid, { fuel: val, roundEnded: val === 0 });
                            }}
                            className="pixel-input font-mono-num w-14 px-1.5 py-1 text-xs font-bold"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-bold text-[#CBB796]">
                          STR
                          <input
                            type="number"
                            min={CONFIG.MODIFIER_MIN}
                            max={CONFIG.MODIFIER_MAX}
                            value={p.strMod}
                            onChange={(e) =>
                              onUpdatePlayer(pid, {
                                strMod: clampModifier(Number(e.target.value)),
                              })
                            }
                            className="pixel-input font-mono-num w-14 px-1.5 py-1 text-xs font-bold"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-bold text-[#CBB796]">
                          INV
                          <input
                            type="number"
                            min={CONFIG.MODIFIER_MIN}
                            max={CONFIG.MODIFIER_MAX}
                            value={p.invMod}
                            onChange={(e) =>
                              onUpdatePlayer(pid, {
                                invMod: clampModifier(Number(e.target.value)),
                              })
                            }
                            className="pixel-input font-mono-num w-14 px-1.5 py-1 text-xs font-bold"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {ITEMS.map((itemKey) => (
                        <div
                          key={itemKey}
                          className="pixel-inset-box flex items-center justify-between px-2 py-1.5 text-xs"
                        >
                          <span className="inline-flex items-center gap-1.5 truncate text-[#F5E6C8]">
                            <ItemIcon item={itemKey} size={14} />
                            <span className="truncate">{ID_STRINGS.items[itemKey]}</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`${ID_STRINGS.gmRemoveItem} ${ID_STRINGS.items[itemKey]} ${p.name}`}
                              onClick={() => onAdjustItem(pid, itemKey, -1)}
                              className="pixel-btn-stone p-1"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="font-mono-num w-6 text-center font-bold text-[#F4C15D]">
                              {p.inventory[itemKey]}
                            </span>
                            <button
                              type="button"
                              aria-label={`${ID_STRINGS.gmAddItem} ${ID_STRINGS.items[itemKey]} ${p.name}`}
                              onClick={() => onAdjustItem(pid, itemKey, 1)}
                              className="pixel-btn-stone p-1"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pixel-divider flex items-center justify-between border-t-2 px-6 py-3.5">
          <div className="text-xs font-bold text-[#D4745A]">
            {!dropsValid ? ID_STRINGS.gmDropSumWarning : ''}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn-stone px-4 py-2 text-xs font-bold whitespace-nowrap"
            >
              {ID_STRINGS.closeBtn}
            </button>
            {(tab === 'rules' || tab === 'drops') && (
              <button
                type="button"
                disabled={!dropsValid}
                onClick={() => {
                  onUpdateSettings(draftSettings);
                  onClose();
                }}
                className="pixel-btn-lantern font-display px-4 py-2 text-xs font-bold whitespace-nowrap"
              >
                {ID_STRINGS.gmApplySettings}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
