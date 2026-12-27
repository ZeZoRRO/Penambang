import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DoorOpen,
  Play,
  RefreshCw,
  UserMinus,
  XCircle,
} from 'lucide-react';
import { MiningCanvas } from '../canvas/MiningCanvas';
import { CONFIG } from '../config';
import { getWaitingRoomReadiness } from '../game/engine';
import { generateRoomCode, normalizeRoomCode } from '../game/rng';
import { GeneratedFloor, MiningGameState, PlayerRole } from '../game/types';
import { ID_STRINGS } from '../i18n/id';

interface TitleScreenProps {
  state: MiningGameState;
  floor: GeneratedFloor;
  viewerId: string;
  viewerRole: PlayerRole;
  joinedRoomCode: string;
  hasSavedProgress: boolean;
  onGmOpenRoom: (roomCode: string) => void;
  onGmContinueRoom: () => void;
  onGmStartExpedition: () => void;
  onGmCloseWaitingRoom: () => void;
  onPlayerJoinRoom: (roomCode: string) => Promise<{ ok: boolean; error?: string }>;
  onPlayerToggleReady: () => void;
  onUpdateWaitingModifier: (playerId: string, field: 'strMod' | 'invMod', value: number) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  state,
  floor,
  viewerId,
  viewerRole,
  joinedRoomCode,
  hasSavedProgress,
  onGmOpenRoom,
  onGmContinueRoom,
  onGmStartExpedition,
  onGmCloseWaitingRoom,
  onPlayerJoinRoom,
  onPlayerToggleReady,
  onUpdateWaitingModifier,
}) => {
  const [gmDraftCode, setGmDraftCode] = useState<string>(() =>
    state.roomCode ? state.roomCode : generateRoomCode()
  );
  const [playerCodeInput, setPlayerCodeInput] = useState<string>('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [submittingJoin, setSubmittingJoin] = useState(false);

  useEffect(() => {
    if (state.roomCode && viewerRole === 'GM') {
      setGmDraftCode(state.roomCode);
    }
  }, [state.roomCode, viewerRole]);

  useEffect(() => {
    setJoinError(null);
  }, [viewerId, viewerRole, state.sessionPhase]);

  const handleCopyCode = async (rawCode: string) => {
    const code = normalizeRoomCode(rawCode);
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard may be blocked in some iframe contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handlePlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingJoin) return;
    setSubmittingJoin(true);
    try {
      const res = await onPlayerJoinRoom(playerCodeInput);
      if (!res.ok) {
        setJoinError(res.error ?? ID_STRINGS.roomErrorMismatch);
      } else {
        setJoinError(null);
      }
    } finally {
      setSubmittingJoin(false);
    }
  };

  const viewerHasJoined = Boolean(
    viewerRole === 'PLAYER' &&
      state.roomCode &&
      joinedRoomCode === state.roomCode &&
      state.lobbyJoined?.[viewerId]
  );

  const isWaitingRoomView =
    state.sessionPhase === 'waiting' && (viewerRole === 'GM' || viewerHasJoined);

  const roomAlreadyActive = Boolean(state.roomCode && state.sessionPhase !== 'lobby');
  const canContinueExisting = Boolean(
    hasSavedProgress && state.roomCode && normalizeRoomCode(gmDraftCode) === state.roomCode
  );

  const readiness = getWaitingRoomReadiness(state);
  const viewerReady = Boolean(state.lobbyReady?.[viewerId]);

  return (
    <div className="cave-wall-bg relative h-full w-full overflow-y-auto">
      {/* Live atmospheric Stardew Mines canvas backdrop */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-50">
        <MiningCanvas
          mode="title"
          state={state}
          floor={floor}
          viewerId=""
          viewerRole="PLAYER"
          gmShowHp={false}
          selectedTool="tambang"
          canControlTurn={false}
          lastFeedback={null}
          onTileClick={() => {}}
        />
      </div>

      {/* Warm underground lantern vignette scrim */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(44, 30, 20, 0.42) 0%, rgba(26, 18, 11, 0.94) 82%)',
        }}
      />

      {/* Wooden Mine Support Beams framing left & right edges */}
      <div className="pointer-events-none absolute inset-y-0 left-0 z-[5] hidden w-4 border-r-2 border-[#110B07] bg-[#6B4226] md:block">
        <div className="h-full w-1 bg-[#8B5E3C]" />
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 z-[5] hidden w-4 border-l-2 border-[#110B07] bg-[#6B4226] md:block">
        <div className="ml-auto h-full w-1 bg-[#4A2D18]" />
      </div>

      <div className="relative z-10 flex min-h-full w-full flex-col items-center justify-between px-6 py-5">
        <div />

        <div
          className={`flex w-full flex-col items-center text-center ${
            isWaitingRoomView ? 'max-w-xl' : 'max-w-lg'
          }`}
        >
          {/* 16-bit Pixel-Art Mine Lantern & Pickaxe Crest */}
          <svg
            width={isWaitingRoomView ? 52 : 76}
            height={isWaitingRoomView ? 52 : 76}
            viewBox="0 0 24 24"
            shapeRendering="crispEdges"
            className="pixel-canvas mb-2.5"
            aria-hidden="true"
          >
            {/* Outer timber/stone plaque */}
            <rect x="2" y="2" width="20" height="20" fill="#1A120B" />
            <rect x="3" y="3" width="18" height="18" fill="#6B4226" />
            <rect x="4" y="4" width="16" height="16" fill="#2C1E14" />
            {/* Corner copper rivets */}
            <rect x="3" y="3" width="2" height="2" fill="#C47A3A" />
            <rect x="19" y="3" width="2" height="2" fill="#C47A3A" />
            <rect x="3" y="19" width="2" height="2" fill="#C47A3A" />
            <rect x="19" y="19" width="2" height="2" fill="#C47A3A" />
            {/* Crossed pickaxe behind lantern */}
            <rect x="6" y="16" width="2" height="2" fill="#8B5E3C" />
            <rect x="8" y="14" width="2" height="2" fill="#8B5E3C" />
            <rect x="14" y="8" width="2" height="2" fill="#8B5E3C" />
            <rect x="12" y="5" width="5" height="2" fill="#7D7268" />
            <rect x="16" y="6" width="2" height="4" fill="#A89C8F" />
            {/* Hanging brass mine lantern */}
            <rect x="11" y="5" width="2" height="2" fill="#C47A3A" />
            <rect x="9" y="7" width="6" height="2" fill="#C47A3A" />
            <rect x="8" y="9" width="8" height="8" fill="#1A120B" />
            <rect x="9" y="9" width="6" height="7" fill="#E8A838" />
            <rect x="10" y="10" width="4" height="5" fill="#F4C15D" />
            <rect x="11" y="11" width="2" height="3" fill="#F5E6C8" />
            <rect x="8" y="16" width="8" height="2" fill="#6B4226" />
          </svg>

          <h1
            className={`font-display font-bold uppercase tracking-wider text-[#F4C15D] [text-shadow:3px_3px_0_#110B07] ${
              isWaitingRoomView ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
            }`}
          >
            {ID_STRINGS.appTitle}
          </h1>
          {!isWaitingRoomView && (
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#F5E6C8]">
              {ID_STRINGS.appSubtitle}
            </p>
          )}

          {/* Wooden Framed Cave Board */}
          <div className="pixel-wood-panel mt-5 w-full p-6">
            {isWaitingRoomView ? (
              <div className="space-y-4 text-left" data-testid="waiting-room-panel">
                {/* Header strip */}
                <div className="pixel-divider flex flex-wrap items-start justify-between gap-3 border-b-2 pb-3.5">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-sm font-bold text-[#F4C15D]">
                      {ID_STRINGS.waitingRoomTitle}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#CBB796]">
                      {viewerRole === 'GM'
                        ? ID_STRINGS.waitingSubtitleGm
                        : ID_STRINGS.waitingSubtitlePlayer}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCode(state.roomCode)}
                      title={ID_STRINGS.roomCodeCopyBtn}
                      className="pixel-btn-stone inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs whitespace-nowrap"
                    >
                      <span className="text-[#CBB796]">Kode</span>
                      <span
                        className="font-mono-num font-bold tracking-widest text-[#F4C15D]"
                        data-testid="waiting-room-code"
                      >
                        {state.roomCode}
                      </span>
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#8FB066]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#CBB796]" />
                      )}
                    </button>

                    <span
                      data-testid="waiting-ready-count"
                      className="pixel-inset-box font-mono-num px-2.5 py-1.5 text-xs font-bold tabular-nums text-[#F5E6C8] whitespace-nowrap"
                    >
                      {readiness.readyCount}/{readiness.joinedCount} {ID_STRINGS.waitingStatusReady}
                    </span>
                  </div>
                </div>

                {/* Party Roster */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-[#CBB796]">
                    <span>{ID_STRINGS.waitingRosterTitle}</span>
                    <span>
                      {ID_STRINGS.strModifier} / {ID_STRINGS.invModifier} · Status
                    </span>
                  </div>

                  <div className="pixel-inset-box max-h-[220px] divide-y-2 divide-[#3D3228] overflow-y-auto">
                    {(() => {
                      const minerIds = state.turnOrder.filter((pid) => {
                        const p = state.players[pid];
                        return Boolean(p) && p.role !== 'GM';
                      });
                      if (minerIds.length === 0) {
                        return (
                          <div className="px-3 py-5 text-center text-xs text-[#CBB796]">
                            {ID_STRINGS.waitingNeedJoinNotice}
                          </div>
                        );
                      }
                      return minerIds.map((pid) => {
                        const p = state.players[pid];
                        if (!p) return null;
                        const isJoined = Boolean(state.lobbyJoined?.[pid]);
                        const isReady = isJoined && Boolean(state.lobbyReady?.[pid]);
                        const isMe = pid === viewerId;
                        const canEditThisPlayer = viewerRole === 'GM' || (isMe && isJoined);

                      return (
                        <div
                          key={pid}
                          data-testid={`waiting-row-${pid}`}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 text-xs ${
                            isMe ? 'bg-[#3D2B1C]' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="inline-block h-3 w-3 shrink-0 border border-[#110B07]"
                              style={{ backgroundColor: p.color }}
                            />
                            <span className="truncate font-bold text-[#F5E6C8]">{p.name}</span>
                            {isMe && (
                              <span className="text-[11px] font-bold text-[#F4C15D]">
                                ({ID_STRINGS.waitingYourCharacterLabel})
                              </span>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            {canEditThisPlayer ? (
                              <div className="flex items-center gap-2">
                                <label className="flex items-center gap-1 text-[11px] font-bold text-[#CBB796]">
                                  <span>{ID_STRINGS.strModifier}</span>
                                  <input
                                    type="number"
                                    min={CONFIG.MODIFIER_MIN}
                                    max={CONFIG.MODIFIER_MAX}
                                    value={p.strMod}
                                    aria-label={`${ID_STRINGS.strModifier} ${p.name}`}
                                    onChange={(e) => {
                                      const parsed = Number(e.target.value);
                                      if (!Number.isNaN(parsed)) {
                                        onUpdateWaitingModifier(pid, 'strMod', parsed);
                                      }
                                    }}
                                    className="pixel-input font-mono-num w-12 px-1.5 py-0.5 text-center text-xs font-bold tabular-nums"
                                  />
                                </label>
                                <label className="flex items-center gap-1 text-[11px] font-bold text-[#CBB796]">
                                  <span>{ID_STRINGS.invModifier}</span>
                                  <input
                                    type="number"
                                    min={CONFIG.MODIFIER_MIN}
                                    max={CONFIG.MODIFIER_MAX}
                                    value={p.invMod}
                                    aria-label={`${ID_STRINGS.invModifier} ${p.name}`}
                                    onChange={(e) => {
                                      const parsed = Number(e.target.value);
                                      if (!Number.isNaN(parsed)) {
                                        onUpdateWaitingModifier(pid, 'invMod', parsed);
                                      }
                                    }}
                                    className="pixel-input font-mono-num w-12 px-1.5 py-0.5 text-center text-xs font-bold tabular-nums"
                                  />
                                </label>
                              </div>
                            ) : (
                              <span className="font-mono-num text-[11px] font-bold tabular-nums text-[#CBB796]">
                                {ID_STRINGS.strModifier} {p.strMod >= 0 ? `+${p.strMod}` : p.strMod} ·{' '}
                                {ID_STRINGS.invModifier} {p.invMod >= 0 ? `+${p.invMod}` : p.invMod}
                              </span>
                            )}

                            {!isJoined ? (
                              <span className="inline-flex min-w-[104px] items-center justify-end gap-1 text-[11px] font-medium text-[#9A856B] whitespace-nowrap">
                                <UserMinus className="h-3.5 w-3.5" />
                                {ID_STRINGS.waitingStatusNotJoined}
                              </span>
                            ) : isReady ? (
                              <span className="inline-flex min-w-[104px] items-center justify-end gap-1 text-[11px] font-bold text-[#8FB066] whitespace-nowrap">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {ID_STRINGS.waitingStatusReady}
                              </span>
                            ) : (
                              <span className="inline-flex min-w-[104px] items-center justify-end gap-1 text-[11px] font-bold text-[#E8A838] whitespace-nowrap">
                                <Clock className="h-3.5 w-3.5" />
                                {ID_STRINGS.waitingStatusWaiting}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                      });
                    })()}
                  </div>
                </div>

                {/* Role Footer Actions */}
                {viewerRole === 'GM' ? (
                  <div className="space-y-2.5 pt-1">
                    <p
                      data-testid="gm-waiting-notice"
                      className={`text-xs font-bold ${
                        readiness.canStart ? 'text-[#8FB066]' : 'text-[#E8A838]'
                      }`}
                    >
                      {readiness.joinedCount === 0
                        ? ID_STRINGS.waitingNeedJoinNotice
                        : !readiness.allJoinedReady
                        ? ID_STRINGS.waitingNeedAllReadyNotice
                        : ID_STRINGS.waitingAllReadyNotice}
                    </p>
                    <div className="flex flex-col gap-2.5 sm:flex-row">
                      <button
                        type="button"
                        data-start="true"
                        disabled={!readiness.canStart}
                        onClick={onGmStartExpedition}
                        className="pixel-btn-lantern font-display inline-flex flex-1 items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold whitespace-nowrap"
                      >
                        <Play className="h-4 w-4" />
                        {ID_STRINGS.waitingStartExpeditionBtn}
                      </button>
                      <button
                        type="button"
                        onClick={onGmCloseWaitingRoom}
                        className="pixel-btn-stone inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                      >
                        <XCircle className="h-3.5 w-3.5 text-[#CBB796]" />
                        {ID_STRINGS.waitingCloseRoomBtn}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    <p className="text-xs font-medium text-[#CBB796]">
                      {viewerReady
                        ? ID_STRINGS.waitingForGmStartNotice
                        : ID_STRINGS.waitingSubtitlePlayer}
                    </p>
                    <button
                      type="button"
                      onClick={onPlayerToggleReady}
                      className={`font-display inline-flex w-full items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold whitespace-nowrap ${
                        viewerReady ? 'pixel-btn-moss' : 'pixel-btn-lantern'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {viewerReady ? ID_STRINGS.waitingUnreadyBtn : ID_STRINGS.waitingReadyBtn}
                    </button>
                  </div>
                )}
              </div>
            ) : viewerRole === 'GM' ? (
              /* GM Room Code Setup View */
              <div className="space-y-3.5 text-left">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="gm-room-code-input" className="font-bold text-[#F5E6C8]">
                    {ID_STRINGS.roomCodeCreateLabel}
                  </label>
                  <span className="font-display text-[11px] font-bold text-[#F4C15D]">
                    {ID_STRINGS.gmRole}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id="gm-room-code-input"
                    type="text"
                    value={gmDraftCode}
                    maxLength={8}
                    onChange={(e) => setGmDraftCode(normalizeRoomCode(e.target.value))}
                    className="pixel-input font-mono-num min-w-0 flex-1 px-3 py-2 text-center text-base font-bold tracking-widest text-[#F4C15D]"
                    aria-label={ID_STRINGS.roomCodeCreateLabel}
                  />
                  <button
                    type="button"
                    onClick={() => setGmDraftCode(generateRoomCode())}
                    title={ID_STRINGS.roomCodeRandomBtn}
                    className="pixel-btn-stone inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-bold whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#E8A838]" />
                    {ID_STRINGS.roomCodeRandomBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(gmDraftCode)}
                    className="pixel-btn-stone inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-bold whitespace-nowrap"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#8FB066]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[#CBB796]" />
                    )}
                    {copied ? ID_STRINGS.roomCodeCopied : ID_STRINGS.roomCodeCopyBtn}
                  </button>
                </div>

                {canContinueExisting ? (
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <button
                      type="button"
                      data-start="true"
                      onClick={onGmContinueRoom}
                      className="pixel-btn-lantern font-display flex-1 px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                    >
                      {ID_STRINGS.continueExpedition} ({state.roomCode})
                    </button>
                    <button
                      type="button"
                      onClick={() => onGmOpenRoom(generateRoomCode())}
                      className="pixel-btn-wood px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                    >
                      {ID_STRINGS.newRoomBtn}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-start="true"
                    disabled={normalizeRoomCode(gmDraftCode).length < 3}
                    onClick={() => onGmOpenRoom(normalizeRoomCode(gmDraftCode) || generateRoomCode())}
                    className="pixel-btn-lantern font-display mt-1 inline-flex w-full items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold whitespace-nowrap"
                  >
                    <DoorOpen className="h-4 w-4" />
                    {ID_STRINGS.startExpedition}
                  </button>
                )}
              </div>
            ) : (
              /* Player Room Code Join Gate */
              <form onSubmit={handlePlayerSubmit} className="space-y-3.5 text-left">
                <p className="text-xs leading-relaxed text-[#CBB796]">
                  {roomAlreadyActive ? ID_STRINGS.roomReadyToJoinNotice : ID_STRINGS.roomWaitingGmNotice}
                </p>

                <div>
                  <label
                    htmlFor="player-room-code-input"
                    className="mb-1.5 block text-xs font-bold text-[#F5E6C8]"
                  >
                    {ID_STRINGS.roomCodeEnterLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="player-room-code-input"
                      type="text"
                      value={playerCodeInput}
                      maxLength={8}
                      placeholder={ID_STRINGS.roomCodePlaceholder}
                      onChange={(e) => {
                        setPlayerCodeInput(normalizeRoomCode(e.target.value));
                        if (joinError) setJoinError(null);
                      }}
                      className="pixel-input font-mono-num min-w-0 flex-1 px-3 py-2 text-center text-base font-bold tracking-widest text-[#F4C15D] placeholder:font-sans placeholder:text-xs placeholder:tracking-normal placeholder:text-[#8E765B]"
                    />
                    <button
                      type="submit"
                      disabled={submittingJoin}
                      className="pixel-btn-lantern font-display inline-flex shrink-0 items-center gap-1.5 px-5 py-2.5 text-xs font-bold disabled:opacity-60 whitespace-nowrap"
                    >
                      <DoorOpen className="h-4 w-4" />
                      {ID_STRINGS.roomCodeJoinBtn}
                    </button>
                  </div>
                </div>

                {joinError && (
                  <p role="alert" className="text-xs font-bold text-[#D4745A]">
                    {joinError}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>

        <p className="pt-3 text-center text-xs tracking-wide text-[#CBB796]">
          {ID_STRINGS.controlHint}
        </p>
      </div>
    </div>
  );
};
