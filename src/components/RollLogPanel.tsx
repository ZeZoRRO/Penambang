import React from 'react';
import { RollLogEntry } from '../game/types';
import { ID_STRINGS } from '../i18n/id';

interface RollLogPanelProps {
  rollLog: RollLogEntry[];
}

export const RollLogPanel: React.FC<RollLogPanelProps> = ({ rollLog }) => {
  return (
    <aside className="pixel-wood-panel flex h-full flex-col p-4">
      <div className="pixel-divider mb-2 flex items-center justify-between gap-2 border-b-2 pb-2.5">
        <h2 className="font-display text-[11px] leading-snug font-bold text-[#F4C15D]">
          {ID_STRINGS.rollLogTitle}
        </h2>
        <span className="font-mono-num shrink-0 text-[11px] font-bold text-[#CBB796]">
          {rollLog.length}/20
        </span>
      </div>

      {rollLog.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-3 text-center text-xs leading-relaxed text-[#CBB796]">
          {ID_STRINGS.rollLogEmpty}
        </div>
      ) : (
        <div className="pixel-inset-box min-h-0 flex-1 divide-y divide-[#3D3228] overflow-y-auto px-2.5">
          {rollLog.map((entry) => {
            const sign = entry.modifier >= 0 ? '+' : '';
            return (
              <div key={entry.id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 truncate font-bold text-[#F5E6C8]">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 border border-[#110B07]"
                      style={{ backgroundColor: entry.playerColor }}
                    />
                    <span className="truncate">{entry.playerName}</span>
                  </span>
                  <span className="font-display text-[10px] font-bold text-[#C47A3A] whitespace-nowrap">
                    {entry.action === 'investigasi'
                      ? ID_STRINGS.actionInvestigate
                      : ID_STRINGS.actionMine}
                  </span>
                </div>

                <div className="font-mono-num mt-1 flex items-center justify-between text-[11px]">
                  <span className="text-[#CBB796]">
                    d20({entry.d20}) {sign}
                    {entry.modifier} ={' '}
                    <strong className="text-[#F4C15D]">{entry.total}</strong>
                  </span>
                  <span className="text-[#9A856B]">{entry.targetLabel}</span>
                </div>

                <p
                  className={`mt-1 text-[11px] leading-snug ${
                    entry.nat === 20 || entry.isShardDrop
                      ? 'font-bold text-[#F4C15D]'
                      : entry.nat === 1
                      ? 'font-bold text-[#D4745A]'
                      : entry.success
                      ? 'font-bold text-[#8FB066]'
                      : 'text-[#CBB796]'
                  }`}
                >
                  {entry.resultText}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
};
