import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { DropRateConfig } from '../config';
import {
  BUILT_IN_DROP_KEYS,
  canApplySimListToSettings,
  dropRatesToSimList,
  findBuiltInDropKeyByLabel,
  getBuiltInDropLabel,
  getSimListTotalWeight,
  runDropListSimulation,
  SimDropEntry,
  simListToDropRates,
} from '../game/engine';
import { GameSettings } from '../game/types';
import { ID_STRINGS } from '../i18n/id';

interface DropSimModalProps {
  settings: GameSettings;
  onApplySettings?: (normalRates: DropRateConfig, hardRates: DropRateConfig) => void;
  onClose: () => void;
}

const SIM_DRAFT_STORAGE_KEY = 'com.yourname.mining-game/sim-drops';

const SUGGESTED_DROPS: string[] = [
  ...BUILT_IN_DROP_KEYS.map((k) => getBuiltInDropLabel(k)),
  'Nugget',
  'Star Piece',
  'Moon Stone',
  'Rare Candy',
  'Helix Fossil',
  'Apricorn',
];

interface StoredSimDraft {
  normalList: SimDropEntry[];
  hardList: SimDropEntry[];
}

function isValidSimList(raw: unknown): raw is SimDropEntry[] {
  return (
    Array.isArray(raw) &&
    raw.every(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as SimDropEntry).id === 'string' &&
        typeof (item as SimDropEntry).label === 'string' &&
        typeof (item as SimDropEntry).weight === 'number' &&
        Number.isFinite((item as SimDropEntry).weight)
    )
  );
}

function loadInitialLists(settings: GameSettings): StoredSimDraft {
  try {
    const raw = window.localStorage.getItem(SIM_DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredSimDraft>;
      if (isValidSimList(parsed.normalList) && isValidSimList(parsed.hardList)) {
        return {
          normalList: parsed.normalList,
          hardList: parsed.hardList,
        };
      }
    }
  } catch {
    // Ignore storage read errors and fall back to active game settings
  }
  return {
    normalList: dropRatesToSimList(settings.normalDropRates, 'n'),
    hardList: dropRatesToSimList(settings.hardDropRates, 'h'),
  };
}

function saveDraftLists(normalList: SimDropEntry[], hardList: SimDropEntry[]): void {
  try {
    window.localStorage.setItem(
      SIM_DRAFT_STORAGE_KEY,
      JSON.stringify({ normalList, hardList } satisfies StoredSimDraft)
    );
  } catch {
    // Ignore storage quota/access errors
  }
}

function clearDraftLists(): void {
  try {
    window.localStorage.removeItem(SIM_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function makeCustomEntryId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const DropSimModal: React.FC<DropSimModalProps> = ({
  settings,
  onApplySettings,
  onClose,
}) => {
  const [seed, setSeed] = useState(424242);
  const [lists, setLists] = useState<StoredSimDraft>(() => loadInitialLists(settings));
  const [appliedNotice, setAppliedNotice] = useState(false);

  const summary = useMemo(
    () => runDropListSimulation(lists.normalList, lists.hardList, 10000, seed),
    [lists.normalList, lists.hardList, seed]
  );

  const canApplyNormal = canApplySimListToSettings(lists.normalList);
  const canApplyHard = canApplySimListToSettings(lists.hardList);
  const canApplyBoth = Boolean(onApplySettings) && canApplyNormal && canApplyHard;
  const hasRunnableWeights = summary.normalTotalWeight > 0 || summary.hardTotalWeight > 0;

  const updateBothLists = (next: StoredSimDraft) => {
    setLists(next);
    setAppliedNotice(false);
    saveDraftLists(next.normalList, next.hardList);
  };

  const updateEntryLabel = (tier: 'normalList' | 'hardList', id: string, label: string) => {
    const matchedKey = findBuiltInDropKeyByLabel(label);
    const nextTier = lists[tier].map((entry) =>
      entry.id === id
        ? {
            ...entry,
            label,
            builtInKey: matchedKey,
          }
        : entry
    );
    updateBothLists({ ...lists, [tier]: nextTier });
  };

  const updateEntryWeight = (tier: 'normalList' | 'hardList', id: string, rawVal: string) => {
    const parsed = Number(rawVal);
    const weight = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const nextTier = lists[tier].map((entry) =>
      entry.id === id ? { ...entry, weight } : entry
    );
    updateBothLists({ ...lists, [tier]: nextTier });
  };

  const addEntry = (tier: 'normalList' | 'hardList') => {
    const prefix = tier === 'normalList' ? 'nc' : 'hc';
    const nextEntry: SimDropEntry = {
      id: makeCustomEntryId(prefix),
      label: ID_STRINGS.simNewItemDefaultName,
      weight: 5,
      builtInKey: undefined,
    };
    updateBothLists({ ...lists, [tier]: [...lists[tier], nextEntry] });
  };

  const removeEntry = (tier: 'normalList' | 'hardList', id: string) => {
    updateBothLists({
      ...lists,
      [tier]: lists[tier].filter((entry) => entry.id !== id),
    });
  };

  const copyTier = (from: 'normalList' | 'hardList', to: 'normalList' | 'hardList') => {
    const prefix = to === 'normalList' ? 'ncp' : 'hcp';
    const cloned = lists[from].map((entry, idx) => ({
      ...entry,
      id: `${prefix}-${idx}-${makeCustomEntryId(prefix)}`,
    }));
    updateBothLists({ ...lists, [to]: cloned });
  };

  const resetToGameSettings = () => {
    clearDraftLists();
    setLists({
      normalList: dropRatesToSimList(settings.normalDropRates, 'n'),
      hardList: dropRatesToSimList(settings.hardDropRates, 'h'),
    });
    setAppliedNotice(false);
    setSeed((s) => s + 17);
  };

  const handleApplyToGame = () => {
    if (!onApplySettings || !canApplyBoth) return;
    onApplySettings(
      simListToDropRates(lists.normalList),
      simListToDropRates(lists.hardList)
    );
    setAppliedNotice(true);
  };

  const rerun = () => {
    setSeed((prev) => prev + 17);
  };

  const renderTable = (
    tier: 'normalList' | 'hardList',
    title: string,
    entries: SimDropEntry[],
    counts: Record<string, number>
  ) => {
    const totalWeight = getSimListTotalWeight(entries);
    const isExact100 = Math.abs(totalWeight - 100) < 0.001;
    const isOtherHard = tier === 'normalList';

    return (
      <div className="pixel-inset-box flex min-w-0 flex-col p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xs font-bold text-[#F4C15D]">{title}</h3>
          <div className="flex items-center gap-2">
            <span
              className={`font-mono-num border-2 px-1.5 py-0.5 text-[11px] font-bold ${
                isExact100
                  ? 'border-[#526E35] bg-[#2D3B1E] text-[#C8DFAA]'
                  : 'border-[#7D3A29] bg-[#3E1F18] text-[#F2B5A2]'
              }`}
            >
              {ID_STRINGS.simTotalLabel}: {totalWeight}%
            </span>
            <button
              type="button"
              onClick={() => copyTier(tier, isOtherHard ? 'hardList' : 'normalList')}
              className="pixel-btn-stone flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
              title={isOtherHard ? ID_STRINGS.simCopyToHardBtn : ID_STRINGS.simCopyToNormalBtn}
            >
              {isOtherHard ? (
                <>
                  <span>{ID_STRINGS.simCopyToHardBtn}</span>
                  <ArrowRight className="h-3 w-3" />
                </>
              ) : (
                <>
                  <ArrowLeft className="h-3 w-3" />
                  <span>{ID_STRINGS.simCopyToNormalBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {totalWeight <= 0 ? (
          <p className="mb-2 border-2 border-[#7D3A29] bg-[#3E1F18] px-2 py-1.5 text-[11px] text-[#F2B5A2]">
            {ID_STRINGS.simEmptyWarning}
          </p>
        ) : !isExact100 ? (
          <p className="mb-2 text-[11px] leading-snug text-[#D4A459]">
            {ID_STRINGS.simNormalizedNote}
          </p>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b-2 border-[#3D3228] text-[#CBB796]">
                <th className="py-1.5 pr-1.5">{ID_STRINGS.simItemCol}</th>
                <th className="w-14 py-1.5 px-1 text-right">{ID_STRINGS.simCountCol}</th>
                <th className="w-16 py-1.5 px-1 text-right">{ID_STRINGS.simActualPctCol}</th>
                <th className="w-20 py-1.5 px-1 text-right">{ID_STRINGS.simTargetPctCol}</th>
                <th className="w-8 py-1.5 pl-1" aria-label={ID_STRINGS.simRemoveItemLabel} />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const count = counts[entry.id] ?? 0;
                const actualPct =
                  summary.trials > 0 && totalWeight > 0
                    ? ((count / summary.trials) * 100).toFixed(1)
                    : '0.0';
                const isCustom = !entry.builtInKey;

                return (
                  <tr key={entry.id} className="border-b border-[#3D3228] text-[#F5E6C8]">
                    <td className="py-1.5 pr-1.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          list="drop-sim-suggestions"
                          value={entry.label}
                          placeholder={ID_STRINGS.simItemNamePlaceholder}
                          aria-label={`${ID_STRINGS.simItemCol} ${title}`}
                          onChange={(e) => updateEntryLabel(tier, entry.id, e.target.value)}
                          className={`pixel-input w-full min-w-[115px] px-2 py-1 text-xs ${
                            isCustom ? 'text-[#F4C15D]' : 'text-[#F5E6C8]'
                          }`}
                        />
                      </div>
                    </td>
                    <td className="font-mono-num py-1.5 px-1 text-right text-[#D7C4A3]">
                      {count}
                    </td>
                    <td className="font-mono-num py-1.5 px-1 text-right font-bold text-[#F4C15D]">
                      {actualPct}%
                    </td>
                    <td className="py-1.5 px-1 text-right">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          step={1}
                          value={entry.weight}
                          aria-label={`${ID_STRINGS.simTargetPctCol} ${entry.label}`}
                          onChange={(e) => updateEntryWeight(tier, entry.id, e.target.value)}
                          className="pixel-input font-mono-num w-14 px-1.5 py-1 text-right text-xs"
                        />
                        <span className="text-[11px] text-[#CBB796]">%</span>
                      </div>
                    </td>
                    <td className="py-1.5 pl-1 text-right">
                      <button
                        type="button"
                        onClick={() => removeEntry(tier, entry.id)}
                        aria-label={`${ID_STRINGS.simRemoveItemLabel} ${entry.label}`}
                        className="pixel-btn-rust inline-flex h-7 w-7 items-center justify-center p-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <button
          type="button"
          onClick={() => addEntry(tier)}
          className="pixel-btn-stone mt-2.5 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold"
        >
          <Plus className="h-3.5 w-3.5 text-[#F4C15D]" />
          <span>{ID_STRINGS.simAddItemBtn}</span>
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#110B07]/85 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sim-modal-title"
    >
      <datalist id="drop-sim-suggestions">
        {SUGGESTED_DROPS.map((label) => (
          <option key={label} value={label} />
        ))}
      </datalist>

      <div className="pixel-wood-panel flex max-h-[92vh] w-full max-w-5xl flex-col p-4 sm:p-5">
        <div className="pixel-divider mb-3 flex items-start justify-between gap-3 border-b-2 pb-3">
          <div>
            <h2 id="sim-modal-title" className="font-display text-sm font-bold text-[#F4C15D]">
              {ID_STRINGS.simModalTitle}
            </h2>
            <p className="mt-1 text-xs text-[#CBB796]">{ID_STRINGS.simSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ID_STRINGS.closeBtn}
            className="pixel-btn-stone shrink-0 p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {renderTable(
              'normalList',
              ID_STRINGS.simNormalTitle,
              lists.normalList,
              summary.normal
            )}
            {renderTable(
              'hardList',
              ID_STRINGS.simHardTitle,
              lists.hardList,
              summary.hard
            )}
          </div>
        </div>

        <div className="pixel-divider mt-3 flex flex-col gap-2 border-t-2 pt-3">
          {appliedNotice ? (
            <div className="text-[11px] leading-snug">
              <span className="inline-flex items-center gap-1 font-bold text-[#A5CE78]">
                <Check className="h-3.5 w-3.5 shrink-0" />
                {ID_STRINGS.simAppliedNotice}
              </span>
            </div>
          ) : !canApplyBoth && onApplySettings ? (
            <p className="text-[11px] leading-snug text-[#CBB796]">{ID_STRINGS.simCustomOnlyNote}</p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetToGameSettings}
              className="pixel-btn-stone inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{ID_STRINGS.simResetDefaultBtn}</span>
            </button>
            {onApplySettings && (
              <button
                type="button"
                onClick={handleApplyToGame}
                disabled={!canApplyBoth}
                className="pixel-btn-moss px-3 py-2 text-xs font-bold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
              >
                {ID_STRINGS.simApplyToGameBtn}
              </button>
            )}
            <button
              type="button"
              onClick={rerun}
              disabled={!hasRunnableWeights}
              className="pixel-btn-lantern font-display px-3.5 py-2 text-xs font-bold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
            >
              {ID_STRINGS.simRunBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="pixel-btn-stone px-3.5 py-2 text-xs font-bold whitespace-nowrap"
            >
              {ID_STRINGS.closeBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
