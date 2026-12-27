import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Hammer,
  MapPin,
  Search,
  Settings,
  SkipForward,
  Volume2,
  VolumeX,
  FlaskConical,
  Trash2,
  X,
} from 'lucide-react';
import { soundEngine } from './audio/sound';
import { MiningCanvas } from './canvas/MiningCanvas';
import { DropSimModal } from './components/DropSimModal';
import { ExtensionLauncher } from './components/ExtensionLauncher';
import { GmPanelModal } from './components/GmPanelModal';
import { ImportModal } from './components/ImportModal';
import { InventoryPanel } from './components/InventoryPanel';
import { RollLogPanel } from './components/RollLogPanel';
import { SessionSummary } from './components/SessionSummary';
import { ShareModal } from './components/ShareModal';
import { ShopModal } from './components/ShopModal';
import { TitleScreen } from './components/TitleScreen';
import { CONFIG } from './config';
import {
  applyLobbyEntriesToState,
  applyPlayerMovePacket,
  clampModifier,
  closeWaitingRoomToLobby,
  createInitialGameState,
  descendToFloor,
  endTurn,
  getAdjacentTeammates,
  getLightRadius,
  getPlayerMaxFuel,
  getTurnControlPermissions,
  getWaitingRoomReadiness,
  hasStairsHintDiscovered,
  isIncomingStateNewer,
  isLobbyEntryValidForState,
  isStairsRevealed,
  moveActivePlayer,
  openFreshWaitingRoom,
  performInvestigate,
  performMine,
  pickNewerState,
  purchaseUpgrade,
  resetCurrentFloor,
  resumeToWaitingRoom,
  setMapPing,
  shareResources,
  stampStateRevision,
  startExpeditionFromWaiting,
  startNewSessionFromCheckpoint,
  syncPartyToState,
  syncPartyWithReport,
  updatePlayerModifiers,
} from './game/engine';
import { generateFloor } from './game/floor';
import { generateRoomCode, normalizeRoomCode, roomCodeToSeed } from './game/rng';
import {
  ActionFeedback,
  ActionTool,
  GameSettings,
  ItemId,
  MiningGameState,
  PlatformPlayer,
  PlayerLobbyEntry,
  PlayerMovePacket,
  PlayerRole,
} from './game/types';
import { ID_STRINGS } from './i18n/id';
import { getPlatformAdapter } from './platform';

function getViewParam(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('view');
}

function checkAutostartParam(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function readJoinedRoomCode(playerId: string): string {
  try {
    if (typeof sessionStorage === 'undefined' || !playerId) return '';
    return sessionStorage.getItem(`com.yourname.mining-game/joined-code:${playerId}`) ?? '';
  } catch {
    return '';
  }
}

function writeJoinedRoomCode(playerId: string, code: string): void {
  try {
    if (typeof sessionStorage === 'undefined' || !playerId) return;
    const norm = normalizeRoomCode(code);
    if (norm) {
      sessionStorage.setItem(`com.yourname.mining-game/joined-code:${playerId}`, norm);
    } else {
      sessionStorage.removeItem(`com.yourname.mining-game/joined-code:${playerId}`);
    }
  } catch {
    // Ignore storage restriction
  }
}

const FUEL_SEGMENTS = 12;

export default function App() {
  const adapter = useMemo(() => getPlatformAdapter(), []);
  const [currentPlayer, setCurrentPlayer] = useState<PlatformPlayer | null>(null);
  const [partyPlayers, setPartyPlayers] = useState<PlatformPlayer[]>([]);
  const [gameState, setGameState] = useState<MiningGameState | null>(null);
  const [lobbyEntries, setLobbyEntries] = useState<Record<string, PlayerLobbyEntry>>({});
  const [selectedTool, setSelectedTool] = useState<ActionTool>('tambang');
  const [muted, setMuted] = useState(false);
  const [gmShowHp, setGmShowHp] = useState(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  // Modals & modes
  const [showImportModal, setShowImportModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showGmModal, setShowGmModal] = useState(false);
  const [showSimModal, setShowSimModal] = useState(false);
  const [pingMode, setPingMode] = useState(false);
  const [hasSavedProgress, setHasSavedProgress] = useState(false);
  const [joinedRoomCode, setJoinedRoomCode] = useState<string>('');
  const [headerCodeCopied, setHeaderCodeCopied] = useState(false);

  const viewParam = useMemo(() => getViewParam(), []);
  const isObrLauncher = !adapter.isMock && viewParam !== 'fullscreen';
  const [windowOpen, setWindowOpen] = useState<boolean>(() => {
    if (!adapter.isMock && viewParam !== 'fullscreen') return false;
    if (adapter.isMock && viewParam === 'launcher') return false;
    return true;
  });
  const [launcherClosedNotice, setLauncherClosedNotice] = useState(false);

  const autostartDoneRef = useRef(false);
  const latestStateRef = useRef<MiningGameState | null>(null);
  const currentPlayerRef = useRef<PlatformPlayer | null>(null);
  const latestLobbyRef = useRef<Record<string, PlayerLobbyEntry>>({});
  const pendingPersistRef = useRef<MiningGameState | null>(null);
  const persistTimerRef = useRef<number | null>(null);
  const persistLoopRef = useRef<Promise<void> | null>(null);

  currentPlayerRef.current = currentPlayer;

  const normalizeState = useCallback(
    (raw: MiningGameState): MiningGameState => ({
      ...raw,
      roomCode: normalizeRoomCode(raw.roomCode ?? ''),
      lobbyJoined: raw.lobbyJoined ?? {},
      lobbyReady: raw.lobbyReady ?? {},
    }),
    []
  );

  const drainPersistQueue = useCallback((): Promise<void> => {
    if (persistLoopRef.current) return persistLoopRef.current;
    const loop = (async () => {
      try {
        while (pendingPersistRef.current) {
          const next = pendingPersistRef.current;
          pendingPersistRef.current = null;
          await adapter.setState(next);
        }
      } finally {
        persistLoopRef.current = null;
        if (pendingPersistRef.current) {
          void drainPersistQueue();
        }
      }
    })();
    persistLoopRef.current = loop;
    return loop;
  }, [adapter]);

  const schedulePersist = useCallback(
    (state: MiningGameState, immediate = false) => {
      const me = currentPlayerRef.current;
      const canPersist = me?.role === 'GM' || adapter.isMock;
      if (!canPersist) return;

      pendingPersistRef.current = pickNewerState(pendingPersistRef.current, state);

      if (immediate) {
        if (persistTimerRef.current !== null) {
          window.clearTimeout(persistTimerRef.current);
          persistTimerRef.current = null;
        }
        void drainPersistQueue();
      } else if (persistTimerRef.current === null) {
        persistTimerRef.current = window.setTimeout(() => {
          persistTimerRef.current = null;
          void drainPersistQueue();
        }, 120);
      }
    },
    [adapter, drainPersistQueue]
  );

  const flushPendingPersist = useCallback(async () => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    if (pendingPersistRef.current || persistLoopRef.current) {
      await drainPersistQueue();
    }
  }, [drainPersistQueue]);

  const applyIncomingState = useCallback(
    (incoming: MiningGameState | null): boolean => {
      if (!incoming) return false;
      const norm = normalizeState(incoming);
      if (!isIncomingStateNewer(latestStateRef.current, norm)) {
        return false;
      }
      latestStateRef.current = norm;
      setHasSavedProgress(Boolean(norm.roomCode));
      setGameState(norm);
      return true;
    },
    [normalizeState]
  );

  useEffect(() => {
    let mounted = true;
    let unsubParty: (() => void) | null = null;
    let unsubState: (() => void) | null = null;
    let unsubLobby: (() => void) | null = null;
    let unsubSync: (() => void) | null = null;

    (async () => {
      await adapter.init();
      if (isObrLauncher) {
        await adapter.setActionSize(CONFIG.OBR_LAUNCHER_WIDTH, CONFIG.OBR_LAUNCHER_HEIGHT);
        return;
      }

      const [me, party, existingState, existingLobby] = await Promise.all([
        adapter.getCurrentPlayer(),
        adapter.getPartyPlayers(),
        adapter.getState(),
        adapter.getLobbyEntries(),
      ]);

      if (!mounted) return;
      currentPlayerRef.current = me;
      setCurrentPlayer(me);
      setPartyPlayers(party);
      latestLobbyRef.current = existingLobby ?? {};
      setLobbyEntries(existingLobby ?? {});
      let savedJoined = readJoinedRoomCode(me.id);

      let initialState: MiningGameState;
      if (existingState && existingState.version === 1) {
        const normalizedExisting = normalizeState(existingState);
        setHasSavedProgress(Boolean(normalizedExisting.roomCode));
        initialState = syncPartyToState(normalizedExisting, party);
      } else {
        setHasSavedProgress(false);
        initialState = createInitialGameState(party, 1337, '');
      }

      if (checkAutostartParam() && !autostartDoneRef.current) {
        autostartDoneRef.current = true;
        const autoCode = initialState.roomCode || 'GUA742';
        if (!initialState.roomCode) {
          initialState = stampStateRevision(
            {
              ...createInitialGameState(party, roomCodeToSeed(autoCode), autoCode),
              sessionPhase: 'playing',
            },
            true
          );
          await adapter.setState(initialState);
        } else if (
          initialState.sessionPhase === 'lobby' ||
          initialState.sessionPhase === 'waiting'
        ) {
          initialState = stampStateRevision({ ...initialState, sessionPhase: 'playing' }, true);
          await adapter.setState(initialState);
        }
        savedJoined = autoCode;
        writeJoinedRoomCode(me.id, autoCode);
      } else if (!existingState && (me.role === 'GM' || adapter.isMock)) {
        initialState = stampStateRevision(initialState, true);
        await adapter.setState(initialState);
      }

      if (!mounted) return;
      latestStateRef.current = initialState;
      setJoinedRoomCode(savedJoined);
      setGameState(initialState);

      unsubParty = adapter.onPartyChange(async (updatedParty) => {
        if (!mounted) return;
        const updatedMe = await adapter.getCurrentPlayer();
        currentPlayerRef.current = updatedMe;
        setCurrentPlayer(updatedMe);
        setPartyPlayers(updatedParty);
        setJoinedRoomCode(readJoinedRoomCode(updatedMe.id));
        if (latestStateRef.current) {
          const synced = syncPartyToState(latestStateRef.current, updatedParty);
          latestStateRef.current = synced;
          setGameState(synced);
        }
      });

      unsubState = adapter.onStateChange((incoming) => {
        if (!mounted) return;
        if (incoming) {
          applyIncomingState(incoming);
        } else if (adapter.isMock) {
          const fresh = createInitialGameState(party, 1337, '');
          latestStateRef.current = fresh;
          latestLobbyRef.current = {};
          setHasSavedProgress(false);
          setJoinedRoomCode('');
          setLobbyEntries({});
          setGameState(fresh);
        }
      });

      unsubLobby = adapter.onLobbyChange((incomingLobby) => {
        if (!mounted) return;
        const incoming = incomingLobby ?? {};
        const merged: Record<string, PlayerLobbyEntry> = { ...latestLobbyRef.current };
        for (const [pid, entry] of Object.entries(incoming)) {
          const prev = merged[pid];
          if (!prev || (entry.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
            merged[pid] = entry;
          }
        }
        if (Object.keys(incoming).length === 0) {
          latestLobbyRef.current = {};
          setLobbyEntries({});
        } else {
          latestLobbyRef.current = merged;
          setLobbyEntries(merged);
        }
      });

      unsubSync = adapter.onSyncMessage((msg) => {
        if (!mounted) return;
        const activeMe = currentPlayerRef.current;
        if (msg.kind === 'player_move') {
          const current = latestStateRef.current;
          if (!current) return;
          const updated = applyPlayerMovePacket(current, msg.packet);
          if (!updated) return;
          latestStateRef.current = updated;
          setGameState(updated);
          if (activeMe?.role === 'GM') {
            schedulePersist(updated, false);
          }
        } else if (msg.kind === 'state_update') {
          const applied = applyIncomingState(msg.state);
          if (applied && activeMe?.role === 'GM') {
            schedulePersist(normalizeState(msg.state), true);
          }
        } else if (msg.kind === 'lobby_entry') {
          const entry = msg.entry;
          if (!entry || entry.role !== 'PLAYER' || !entry.playerId) return;
          const prev = latestLobbyRef.current[entry.playerId];
          if (!prev || (entry.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
            const nextLobby = { ...latestLobbyRef.current, [entry.playerId]: entry };
            latestLobbyRef.current = nextLobby;
            setLobbyEntries(nextLobby);
          }
        } else if (msg.kind === 'sync_request') {
          if (activeMe?.role === 'GM' && latestStateRef.current) {
            void adapter.sendSyncMessage({
              kind: 'state_update',
              state: latestStateRef.current,
              senderId: activeMe.id,
              senderRole: 'GM',
            });
          }
        }
      });

      if (me.role !== 'GM') {
        void adapter.sendSyncMessage({ kind: 'sync_request', senderId: me.id });
      }
    })();

    return () => {
      mounted = false;
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      unsubParty?.();
      unsubState?.();
      unsubLobby?.();
      unsubSync?.();
    };
  }, [adapter, isObrLauncher, normalizeState, applyIncomingState, schedulePersist]);

  const handleOpenExtensionWindow = useCallback(async () => {
    setLauncherClosedNotice(false);
    if (!adapter.isMock) {
      await adapter.openFullscreenModal();
    } else {
      setWindowOpen(true);
    }
  }, [adapter]);

  const handleCloseExtensionWindow = useCallback(async () => {
    if (!adapter.isMock) {
      await adapter.closeFullscreenModal();
      if (isObrLauncher) {
        await adapter.closeActionPopover();
      }
    } else {
      setWindowOpen(false);
      setLauncherClosedNotice(true);
      setShowGmModal(false);
      setShowSimModal(false);
      setShowImportModal(false);
      setShowShopModal(false);
      setShowShareModal(false);
    }
  }, [adapter, isObrLauncher]);

  const viewerRole: PlayerRole = currentPlayer?.role ?? 'PLAYER';
  const viewerId = currentPlayer?.id ?? '';

  const waitingViewState = useMemo(() => {
    if (!gameState) return null;
    if (gameState.sessionPhase !== 'waiting') return gameState;
    return applyLobbyEntriesToState(gameState, lobbyEntries, partyPlayers);
  }, [gameState, lobbyEntries, partyPlayers]);

  const isPlayerGateCleared = Boolean(
    gameState &&
      (viewerRole === 'GM' ||
        (Boolean(gameState.roomCode) &&
          joinedRoomCode === gameState.roomCode &&
          (gameState.sessionPhase !== 'waiting' ||
            Boolean(waitingViewState?.lobbyJoined?.[viewerId]))))
  );

  useEffect(() => {
    if (!gameState) return;
    if (
      gameState.sessionPhase === 'lobby' ||
      gameState.sessionPhase === 'waiting' ||
      !isPlayerGateCleared
    ) {
      document.body.dataset.state = 'title';
    } else if (gameState.sessionPhase === 'playing') {
      document.body.dataset.state = 'playing';
    } else {
      document.body.dataset.state = 'gameover';
    }
  }, [gameState, isPlayerGateCleared]);

  const commitState = useCallback(
    async (
      next: MiningGameState,
      options?: { bumpTurnEpoch?: boolean; immediate?: boolean }
    ): Promise<MiningGameState> => {
      const base = latestStateRef.current;
      const stamped = stampStateRevision(
        normalizeState(next),
        Boolean(options?.bumpTurnEpoch),
        Date.now(),
        base?.revision ?? 0,
        base?.turnEpoch ?? 0
      );
      latestStateRef.current = stamped;
      setHasSavedProgress(Boolean(stamped.roomCode));
      setGameState(stamped);

      const me = currentPlayerRef.current;
      if (me) {
        void adapter.sendSyncMessage({
          kind: 'state_update',
          state: stamped,
          senderId: me.id,
          senderRole: me.role,
        });
      }
      schedulePersist(stamped, options?.immediate ?? true);
      return stamped;
    },
    [adapter, normalizeState, schedulePersist]
  );

  const commitPlayerMove = useCallback(
    (next: MiningGameState, movedPlayerId: string) => {
      const base = latestStateRef.current;
      const now = Date.now();
      const stamped = stampStateRevision(
        normalizeState(next),
        false,
        now,
        base?.revision ?? 0,
        base?.turnEpoch ?? 0
      );
      latestStateRef.current = stamped;
      setGameState(stamped);

      const moved = stamped.players[movedPlayerId];
      const me = currentPlayerRef.current;
      if (moved && me) {
        const packet: PlayerMovePacket = {
          roomCode: normalizeRoomCode(stamped.roomCode),
          lobbyResetAt: stamped.lobbyResetAt ?? 0,
          floorNumber: stamped.floorNumber,
          turnEpoch: stamped.turnEpoch ?? 0,
          revision: stamped.revision ?? 1,
          playerId: movedPlayerId,
          x: moved.x,
          y: moved.y,
          turnMovesLeft: stamped.turnMovesLeft,
          updatedAt: now,
        };
        void adapter.sendSyncMessage({
          kind: 'player_move',
          packet,
          senderId: me.id,
        });
      }
      schedulePersist(stamped, false);
    },
    [adapter, normalizeState, schedulePersist]
  );

  const getAuthoritativeLatestState = useCallback(async (): Promise<MiningGameState | null> => {
    await flushPendingPersist();
    const serverRaw = await adapter.getState();
    const serverNorm = serverRaw ? normalizeState(serverRaw) : null;
    const picked = pickNewerState(latestStateRef.current, serverNorm);
    if (picked) {
      latestStateRef.current = picked;
    }
    return picked;
  }, [adapter, flushPendingPersist, normalizeState]);

  const floor = useMemo(() => {
    if (!gameState) return generateFloor(1337, 1);
    return generateFloor(gameState.roomSeed, gameState.floorNumber);
  }, [gameState?.roomSeed, gameState?.floorNumber]);

  const stairsFound = useMemo(
    () => (gameState ? isStairsRevealed(gameState, floor) : false),
    [gameState, floor]
  );

  const stairsHintFound = useMemo(
    () => (gameState ? hasStairsHintDiscovered(gameState) : false),
    [gameState]
  );

  const { canActAsPlayer, canEndTurn } = useMemo(() => {
    if (!gameState || !currentPlayer) {
      return { canActAsPlayer: false, canEndTurn: false };
    }
    return getTurnControlPermissions(gameState, currentPlayer.id, viewerRole, isPlayerGateCleared);
  }, [gameState, currentPlayer, viewerRole, isPlayerGateCleared]);

  const activePlayer =
    gameState && gameState.activePlayerId
      ? gameState.players[gameState.activePlayerId] ?? null
      : null;

  const inspectedInventoryPlayer = useMemo(() => {
    if (!gameState) return null;
    if (viewerRole === 'PLAYER' && gameState.players[viewerId]) {
      return gameState.players[viewerId];
    }
    if (activePlayer) return activePlayer;
    const firstId = gameState.turnOrder[0];
    return firstId ? gameState.players[firstId] ?? null : null;
  }, [gameState, viewerRole, viewerId, activePlayer]);

  const handleGmOpenRoom = useCallback(
    async (rawCode: string) => {
      const code = normalizeRoomCode(rawCode) || generateRoomCode();
      const seed = roomCodeToSeed(code);
      const freshParty = await adapter.getPartyPlayers();
      setPartyPlayers(freshParty);
      await adapter.clearLobbyEntries();
      latestLobbyRef.current = {};
      setLobbyEntries({});
      const next = openFreshWaitingRoom(freshParty, seed, code, Date.now());
      setHasSavedProgress(true);
      await commitState(next, { bumpTurnEpoch: true, immediate: true });
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [adapter, commitState]
  );

  const handleGmContinueRoom = useCallback(async () => {
    const [latest, freshParty] = await Promise.all([
      getAuthoritativeLatestState(),
      adapter.getPartyPlayers(),
    ]);
    if (!latest) return;
    setPartyPlayers(freshParty);
    await adapter.clearLobbyEntries();
    latestLobbyRef.current = {};
    setLobbyEntries({});
    const next = resumeToWaitingRoom(latest, freshParty, Date.now());
    await commitState(next, { bumpTurnEpoch: true, immediate: true });
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [adapter, getAuthoritativeLatestState, commitState]);

  const handleGmStartExpedition = useCallback(async () => {
    const [latestRaw, serverLobby, freshParty] = await Promise.all([
      getAuthoritativeLatestState(),
      adapter.getLobbyEntries(),
      adapter.getPartyPlayers(),
    ]);
    if (!latestRaw) return;
    const mergedLobby: Record<string, PlayerLobbyEntry> = { ...serverLobby };
    for (const [pid, entry] of Object.entries(latestLobbyRef.current)) {
      const prev = mergedLobby[pid];
      if (!prev || (entry.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
        mergedLobby[pid] = entry;
      }
    }
    const merged = applyLobbyEntriesToState(latestRaw, mergedLobby, freshParty);
    if (!getWaitingRoomReadiness(merged).canStart) return;
    const next = startExpeditionFromWaiting(merged);
    soundEngine.playUpgrade();
    await commitState(next, { bumpTurnEpoch: true, immediate: true });
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [adapter, getAuthoritativeLatestState, commitState]);

  const handleGmCloseWaitingRoom = useCallback(async () => {
    const latest = await getAuthoritativeLatestState();
    if (!latest) return;
    await adapter.clearLobbyEntries();
    latestLobbyRef.current = {};
    setLobbyEntries({});
    await commitState(closeWaitingRoomToLobby(latest, Date.now()), {
      bumpTurnEpoch: true,
      immediate: true,
    });
  }, [adapter, getAuthoritativeLatestState, commitState]);

  const handlePlayerJoinRoom = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; error?: string }> => {
      const code = normalizeRoomCode(rawCode);
      if (!code) {
        return { ok: false, error: ID_STRINGS.roomErrorEmpty };
      }
      const [latest, freshLobby, me, freshParty] = await Promise.all([
        getAuthoritativeLatestState(),
        adapter.getLobbyEntries(),
        adapter.getCurrentPlayer(),
        adapter.getPartyPlayers(),
      ]);
      const baseState = latest ?? latestStateRef.current;
      const latestRoomCode = normalizeRoomCode(baseState?.roomCode ?? '');
      if (!baseState || !latestRoomCode || baseState.sessionPhase === 'lobby') {
        return { ok: false, error: ID_STRINGS.roomErrorNotOpen };
      }
      if (code !== latestRoomCode) {
        return { ok: false, error: ID_STRINGS.roomErrorMismatch };
      }

      writeJoinedRoomCode(me.id, code);
      setJoinedRoomCode(code);
      if (me.role !== 'GM') {
        if (baseState.sessionPhase === 'waiting') {
          const prevEntry = isLobbyEntryValidForState(freshLobby[me.id], baseState)
            ? freshLobby[me.id]
            : undefined;
          const basePlayer = baseState.players[me.id];
          const entry: PlayerLobbyEntry = {
            roomCode: latestRoomCode,
            roomResetAt: baseState.lobbyResetAt ?? 0,
            playerId: me.id,
            name: me.name,
            color: me.color,
            role: 'PLAYER',
            joined: true,
            ready: prevEntry ? prevEntry.ready : false,
            strMod: prevEntry ? prevEntry.strMod : basePlayer?.strMod ?? 1,
            invMod: prevEntry ? prevEntry.invMod : basePlayer?.invMod ?? 1,
            updatedAt: Date.now(),
          };
          latestLobbyRef.current = { ...latestLobbyRef.current, [me.id]: entry };
          setLobbyEntries(latestLobbyRef.current);
          await adapter.setPlayerLobbyEntry(entry);
        } else {
          const synced = syncPartyToState(baseState, freshParty);
          if (synced !== baseState) {
            await commitState(synced, { immediate: true });
          }
          void adapter.sendSyncMessage({ kind: 'sync_request', senderId: me.id });
        }
      }
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return { ok: true };
    },
    [adapter, getAuthoritativeLatestState, commitState]
  );

  const handlePlayerToggleReady = useCallback(async () => {
    const [latestRaw, freshLobby, me] = await Promise.all([
      getAuthoritativeLatestState(),
      adapter.getLobbyEntries(),
      adapter.getCurrentPlayer(),
    ]);
    const latest = latestRaw ?? latestStateRef.current;
    if (!latest || latest.sessionPhase !== 'waiting' || me.role === 'GM') return;
    const prevCandidate = freshLobby[me.id] ?? latestLobbyRef.current[me.id];
    const prevEntry = isLobbyEntryValidForState(prevCandidate, latest)
      ? prevCandidate
      : undefined;
    const basePlayer = latest.players[me.id];
    const currentReady = prevEntry
      ? Boolean(prevEntry.ready)
      : Boolean(latest.lobbyReady?.[me.id]);
    const entry: PlayerLobbyEntry = {
      roomCode: normalizeRoomCode(latest.roomCode),
      roomResetAt: latest.lobbyResetAt ?? 0,
      playerId: me.id,
      name: me.name,
      color: me.color,
      role: 'PLAYER',
      joined: true,
      ready: !currentReady,
      strMod: prevEntry ? prevEntry.strMod : basePlayer?.strMod ?? 1,
      invMod: prevEntry ? prevEntry.invMod : basePlayer?.invMod ?? 1,
      updatedAt: Date.now(),
    };
    latestLobbyRef.current = { ...latestLobbyRef.current, [me.id]: entry };
    setLobbyEntries(latestLobbyRef.current);
    soundEngine.playShare();
    await adapter.setPlayerLobbyEntry(entry);
  }, [adapter, getAuthoritativeLatestState]);

  const handleUpdateWaitingModifier = useCallback(
    async (playerId: string, field: 'strMod' | 'invMod', value: number) => {
      const [latestRaw, freshLobby, freshParty] = await Promise.all([
        getAuthoritativeLatestState(),
        adapter.getLobbyEntries(),
        adapter.getPartyPlayers(),
      ]);
      const latest = latestRaw ?? latestStateRef.current;
      if (!latest) return;
      const clamped = clampModifier(value);
      if (latest.sessionPhase === 'waiting') {
        const partyMember = freshParty.find((p) => p.id === playerId);
        const existingPlayer = latest.players[playerId];
        if ((partyMember?.role ?? existingPlayer?.role) === 'GM') return;
        const prevCandidate = freshLobby[playerId] ?? latestLobbyRef.current[playerId];
        const prevEntry = isLobbyEntryValidForState(prevCandidate, latest)
          ? prevCandidate
          : undefined;
        const entry: PlayerLobbyEntry = {
          roomCode: normalizeRoomCode(latest.roomCode),
          roomResetAt: latest.lobbyResetAt ?? 0,
          playerId,
          name: prevEntry?.name ?? partyMember?.name ?? existingPlayer?.name ?? 'Penambang',
          color: prevEntry?.color ?? partyMember?.color ?? existingPlayer?.color ?? '#F59E0B',
          role: 'PLAYER',
          joined: prevEntry ? prevEntry.joined : Boolean(latest.lobbyJoined?.[playerId]),
          ready: prevEntry ? prevEntry.ready : Boolean(latest.lobbyReady?.[playerId]),
          strMod:
            field === 'strMod'
              ? clamped
              : prevEntry?.strMod ?? existingPlayer?.strMod ?? 1,
          invMod:
            field === 'invMod'
              ? clamped
              : prevEntry?.invMod ?? existingPlayer?.invMod ?? 1,
          updatedAt: Date.now(),
        };
        latestLobbyRef.current = { ...latestLobbyRef.current, [playerId]: entry };
        setLobbyEntries(latestLobbyRef.current);
        await adapter.setPlayerLobbyEntry(entry);
      } else {
        const next = updatePlayerModifiers(latest, playerId, { [field]: clamped });
        await commitState(next, { immediate: true });
      }
    },
    [adapter, getAuthoritativeLatestState, commitState]
  );

  const handleMove = useCallback(
    async (dx: number, dy: number) => {
      const current = latestStateRef.current;
      if (!current || !canActAsPlayer || !current.activePlayerId) {
        if (current?.sessionPhase === 'playing') {
          setFeedback({
            type: 'info',
            message: viewerRole === 'GM' ? ID_STRINGS.gmCannotMovePlayer : ID_STRINGS.notYourTurn,
          });
        }
        return;
      }
      const currentFloor = generateFloor(current.roomSeed, current.floorNumber);
      const res = moveActivePlayer(current, currentFloor, dx, dy);
      if (res.moved) {
        soundEngine.playStep();
        commitPlayerMove(res.state, current.activePlayerId);
      } else if (res.feedback) {
        setFeedback(res.feedback);
      }
    },
    [canActAsPlayer, viewerRole, commitPlayerMove]
  );

  const handleTilePing = useCallback(
    async (tx: number, ty: number) => {
      const current = latestStateRef.current;
      const me = currentPlayerRef.current;
      if (!current || current.sessionPhase !== 'playing' || !me) return;
      if (!canActAsPlayer && viewerRole !== 'GM') return;
      const actor = current.players[me.id] ?? me;
      const next = setMapPing(current, actor, tx, ty);
      soundEngine.playPing();
      setPingMode(false);
      setFeedback({ type: 'info', message: `${ID_STRINGS.pingSentPrefix} ${actor.name}` });
      await commitState(next, { immediate: true });
    },
    [canActAsPlayer, viewerRole, commitState]
  );

  const handleTileClick = useCallback(
    async (tx: number, ty: number) => {
      const current = latestStateRef.current;
      if (!current || current.sessionPhase !== 'playing') return;
      const currentFloor = generateFloor(current.roomSeed, current.floorNumber);

      const clickedStairs =
        tx === currentFloor.stairsPos.x &&
        ty === currentFloor.stairsPos.y &&
        isStairsRevealed(current, currentFloor);

      if (clickedStairs) {
        if (!current.stairsApproved) {
          setFeedback({ type: 'info', message: ID_STRINGS.stairsWaitingApproval });
          return;
        }
        if (!canActAsPlayer && viewerRole !== 'GM') {
          setFeedback({ type: 'error', message: ID_STRINGS.notYourTurn });
          return;
        }
        const base = viewerRole === 'GM' ? (await getAuthoritativeLatestState()) ?? current : current;
        soundEngine.playUpgrade();
        const descended = descendToFloor(base, base.floorNumber + 1, false);
        setFeedback({
          type: 'info',
          message: `${ID_STRINGS.floorLabel} ${descended.floorNumber}`,
        });
        await commitState(descended, { bumpTurnEpoch: true, immediate: true });
        return;
      }

      if (!canActAsPlayer) {
        setFeedback({
          type: viewerRole === 'GM' ? 'info' : 'error',
          message: viewerRole === 'GM' ? ID_STRINGS.gmCannotMovePlayer : ID_STRINGS.notYourTurn,
        });
        return;
      }

      if (selectedTool === 'investigasi') {
        const res = performInvestigate(current, currentFloor, tx, ty);
        setFeedback(res.feedback);
        if (res.state !== current) {
          const latest = res.state.rollLog[0];
          soundEngine.playInvestigate(Boolean(latest?.success));
          await commitState(res.state, { immediate: true });
        }
      } else {
        const res = performMine(current, currentFloor, tx, ty);
        setFeedback(res.feedback);
        if (res.state !== current) {
          if (res.feedback.type === 'shard') {
            const targetStone = currentFloor.tiles[ty]?.[tx]?.stone;
            const isExtraRare = Boolean(targetStone?.isRichVein || res.feedback.nat === 20);
            soundEngine.playRareCrystal(isExtraRare);
          } else if (res.feedback.type === 'break') {
            soundEngine.playBreak();
          } else {
            soundEngine.playCrack(res.feedback.nat === 1);
          }
          const turnEndedByNat1 = res.state.activePlayerId !== current.activePlayerId;
          await commitState(res.state, { bumpTurnEpoch: turnEndedByNat1, immediate: true });
        }
      }
    },
    [canActAsPlayer, viewerRole, selectedTool, getAuthoritativeLatestState, commitState]
  );

  const handleEndTurn = useCallback(async () => {
    if (!canEndTurn) return;
    const base =
      viewerRole === 'GM'
        ? await getAuthoritativeLatestState()
        : latestStateRef.current;
    if (!base || base.sessionPhase !== 'playing' || !base.activePlayerId) return;
    soundEngine.playTurnEnd();
    const prevPlayer = base.players[base.activePlayerId] ?? null;
    const next = endTurn(base);
    if (prevPlayer && next.players[prevPlayer.id]?.fuel === 0) {
      setFeedback({ type: 'info', message: `${prevPlayer.name}: ${ID_STRINGS.outOfFuelMsg}` });
    }
    await commitState(next, { bumpTurnEpoch: true, immediate: true });
  }, [canEndTurn, viewerRole, getAuthoritativeLatestState, commitState]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isObrLauncher || !windowOpen) return;
      if (!gameState || gameState.sessionPhase !== 'playing' || !isPlayerGateCleared) return;
      if (showImportModal || showShopModal || showShareModal || showGmModal || showSimModal) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'w' || e.key === 'ArrowUp') {
        e.preventDefault();
        handleMove(0, -1);
      } else if (key === 's' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleMove(0, 1);
      } else if (key === 'a' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleMove(-1, 0);
      } else if (key === 'd' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleMove(1, 0);
      } else if (key === '1' && viewerRole !== 'GM') {
        e.preventDefault();
        setPingMode(false);
        setSelectedTool('investigasi');
      } else if (key === '2' && viewerRole !== 'GM') {
        e.preventDefault();
        setPingMode(false);
        setSelectedTool('tambang');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isObrLauncher, windowOpen, gameState, isPlayerGateCleared, viewerRole, showImportModal, showShopModal, showShareModal, showGmModal, showSimModal, handleMove]);

  if (isObrLauncher || !windowOpen) {
    return (
      <ExtensionLauncher
        compact={isObrLauncher}
        isClosedNotice={launcherClosedNotice}
        onOpen={handleOpenExtensionWindow}
        onClose={handleCloseExtensionWindow}
      />
    );
  }

  if (!gameState || !currentPlayer) {
    return (
      <div className="cave-wall-bg flex h-full w-full items-center justify-center text-sm text-[#F5E6C8]">
        Memuat Lentera Tambang...
      </div>
    );
  }

  // Dev-only MockAdapter switcher bar (hidden in real Owlbear Rodeo runtime)
  const renderDevBar = () => {
    if (!adapter.isMock) return null;
    return (
      <div
        data-testid="dev-mock-panel"
        className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#6B4226] bg-[#1A120B] px-3.5 py-1.5 text-[11px]"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-display font-bold text-[#F4C15D]">{ID_STRINGS.devPanelTitle}:</span>
          <span className="text-[#CBB796]">{ID_STRINGS.devActingAs}</span>
          {CONFIG.MOCK_PLAYERS.map((mp) => {
            const isSelected = currentPlayer.id === mp.id;
            return (
              <button
                key={mp.id}
                type="button"
                onClick={() => adapter.switchMockActor?.(mp.id)}
                className={`px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                  isSelected ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                }`}
              >
                {mp.name}
              </button>
            );
          })}
          <span className="mx-1 text-[#6B4226]">|</span>
          <span className="text-[#CBB796]">{ID_STRINGS.devSwitchRole}:</span>
          {(['PLAYER', 'GM'] as PlayerRole[]).map((roleOption) => (
            <button
              key={roleOption}
              type="button"
              onClick={() => adapter.setMockRoleOverride?.(roleOption)}
              className={`px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                viewerRole === roleOption ? 'pixel-btn-moss' : 'pixel-btn-stone'
              }`}
            >
              {roleOption === 'GM' ? ID_STRINGS.gmRole : ID_STRINGS.playerRole}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {viewerRole === 'GM' && (
            <button
              type="button"
              onClick={() => setShowSimModal(true)}
              className="pixel-btn-wood inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap"
            >
              <FlaskConical className="h-3 w-3 text-[#F4C15D]" />
              {ID_STRINGS.devSimulateDrops}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              adapter.clearMockStorage?.();
              setGmShowHp(false);
            }}
            className="pixel-btn-rust inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap"
          >
            <Trash2 className="h-3 w-3" />
            {ID_STRINGS.devResetStorage}
          </button>
        </div>
      </div>
    );
  };

  if (
    gameState.sessionPhase === 'lobby' ||
    gameState.sessionPhase === 'waiting' ||
    !isPlayerGateCleared
  ) {
    return (
      <div className="flex h-full w-full flex-col">
        {renderDevBar()}
        <div className="relative min-h-0 flex-1">
          <button
            type="button"
            onClick={handleCloseExtensionWindow}
            aria-label={ID_STRINGS.extensionCloseWindowLabel}
            className="pixel-btn-rust absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            <span>{ID_STRINGS.extensionCloseBtn}</span>
          </button>
          <TitleScreen
            state={waitingViewState ?? gameState}
            floor={floor}
            viewerId={viewerId}
            viewerRole={viewerRole}
            joinedRoomCode={joinedRoomCode}
            hasSavedProgress={hasSavedProgress}
            onGmOpenRoom={handleGmOpenRoom}
            onGmContinueRoom={handleGmContinueRoom}
            onGmStartExpedition={handleGmStartExpedition}
            onGmCloseWaitingRoom={handleGmCloseWaitingRoom}
            onPlayerJoinRoom={handlePlayerJoinRoom}
            onPlayerToggleReady={handlePlayerToggleReady}
            onUpdateWaitingModifier={handleUpdateWaitingModifier}
          />
        </div>
        {showSimModal && viewerRole === 'GM' && (
          <DropSimModal
            settings={gameState.settings}
            onApplySettings={async (normalDropRates, hardDropRates) => {
              const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
              await commitState(
                {
                  ...base,
                  settings: {
                    ...base.settings,
                    normalDropRates,
                    hardDropRates,
                  },
                },
                { immediate: true }
              );
            }}
            onClose={() => setShowSimModal(false)}
          />
        )}
      </div>
    );
  }

  if (gameState.sessionPhase === 'summary') {
    return (
      <div className="flex h-full w-full flex-col">
        {renderDevBar()}
        <div className="min-h-0 flex-1">
          <SessionSummary
            state={gameState}
            isGm={viewerRole === 'GM'}
            onReturnToGame={async () => {
              const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
              await commitState({ ...base, sessionPhase: 'playing' }, { bumpTurnEpoch: true, immediate: true });
            }}
            onStartNewSession={async () => {
              const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
              await commitState(startNewSessionFromCheckpoint(base), { bumpTurnEpoch: true, immediate: true });
            }}
            onCloseWindow={handleCloseExtensionWindow}
          />
        </div>
        {showSimModal && viewerRole === 'GM' && (
          <DropSimModal
            settings={gameState.settings}
            onApplySettings={async (normalDropRates, hardDropRates) => {
              const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
              await commitState(
                {
                  ...base,
                  settings: {
                    ...base.settings,
                    normalDropRates,
                    hardDropRates,
                  },
                },
                { immediate: true }
              );
            }}
            onClose={() => setShowSimModal(false)}
          />
        )}
      </div>
    );
  }

  // Active Playing View
  const allOutOfFuel =
    gameState.turnOrder.length > 0 &&
    gameState.turnOrder.every((id) => {
      const p = gameState.players[id];
      return !p || p.fuel <= 0 || p.roundEnded;
    });

  const activeFuel = activePlayer?.fuel ?? 0;
  const activeMaxFuel = activePlayer
    ? getPlayerMaxFuel(activePlayer, gameState.settings)
    : gameState.settings.baseFuel;
  const activeLightRadius = activePlayer
    ? getLightRadius(activePlayer, gameState.floorNumber, gameState.settings)
    : 0;
  const fuelPct = Math.max(0, Math.min(100, Math.round((activeFuel / Math.max(1, activeMaxFuel)) * 100)));
  const litSegments = Math.round((fuelPct / 100) * FUEL_SEGMENTS);

  return (
    <div className="cave-wall-bg flex h-full w-full flex-col text-[#F5E6C8]">
      {renderDevBar()}

      {/* Top Wooden Mine Plank HUD Bar */}
      <header className="pixel-timber-bar flex flex-wrap items-center justify-between gap-4 border-b-2 px-4 py-2">
        {/* Zone 1: Floor, Room Code & Stairs */}
        <div className="flex items-center gap-3">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-sm font-bold text-[#F4C15D] whitespace-nowrap">
              {ID_STRINGS.floorLabel}{' '}
              <span className="font-mono-num" data-testid="floor-number">
                {gameState.floorNumber}
              </span>
            </span>
            <span className="text-xs text-[#CBB796] whitespace-nowrap">
              · {ID_STRINGS.checkpointLabel}{' '}
              <span className="font-mono-num font-bold text-[#F5E6C8]">{gameState.checkpointFloor}</span>
            </span>
          </div>

          {gameState.roomCode && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(gameState.roomCode);
                } catch {
                  // Ignore clipboard errors
                }
                setHeaderCodeCopied(true);
                setTimeout(() => setHeaderCodeCopied(false), 1500);
              }}
              title={ID_STRINGS.roomCodeCopyBtn}
              className="pixel-btn-stone inline-flex items-center gap-1.5 px-2.5 py-1 text-xs whitespace-nowrap"
            >
              <span className="text-[#CBB796]">Kode</span>
              <span
                className="font-mono-num font-bold tracking-wider text-[#F4C15D]"
                data-testid="active-room-code"
              >
                {gameState.roomCode}
              </span>
              {headerCodeCopied ? (
                <Check className="h-3 w-3 text-[#8FB066]" />
              ) : (
                <Copy className="h-3 w-3 text-[#CBB796]" />
              )}
            </button>
          )}

          {stairsFound && (
            <div className="flex items-center gap-2 border-l-2 border-[#6B4226] pl-3">
              <span className="font-display text-xs font-bold text-[#F4C15D] whitespace-nowrap">
                {ID_STRINGS.stairsRevealed}
              </span>
              {!gameState.stairsApproved ? (
                viewerRole === 'GM' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
                      await commitState(
                        { ...base, stairsRevealed: true, stairsApproved: true },
                        { immediate: true }
                      );
                    }}
                    className="pixel-btn-moss inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold whitespace-nowrap"
                  >
                    <ArrowDownCircle className="h-3.5 w-3.5" />
                    {ID_STRINGS.stairsApproveBtn}
                  </button>
                ) : (
                  <span className="text-xs text-[#E8A838] whitespace-nowrap">
                    ({ID_STRINGS.stairsWaitingApproval})
                  </span>
                )
              ) : (
                <button
                  type="button"
                  disabled={!canActAsPlayer && viewerRole !== 'GM'}
                  onClick={async () => {
                    const base =
                      viewerRole === 'GM'
                        ? (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState
                        : latestStateRef.current ?? gameState;
                    await commitState(descendToFloor(base, base.floorNumber + 1, false), {
                      bumpTurnEpoch: true,
                      immediate: true,
                    });
                  }}
                  className="pixel-btn-lantern inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold whitespace-nowrap"
                >
                  <ArrowDownCircle className="h-3.5 w-3.5" />
                  Turun Lantai {gameState.floorNumber + 1}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Zone 2: Party Turn Order Plates */}
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Urutan Giliran Pemain">
          {gameState.turnOrder.map((pid) => {
            const p = gameState.players[pid];
            if (!p || p.role === 'GM') return null;
            const isActive = pid === gameState.activePlayerId;
            return (
              <div
                key={pid}
                className={`flex items-center gap-1.5 border-2 px-2.5 py-1 text-xs ${
                  isActive
                    ? 'border-[#F4C15D] bg-[#6B4226] font-bold text-[#F5E6C8] shadow-[2px_2px_0_#110B07]'
                    : 'border-[#110B07] bg-[#1A120B] text-[#CBB796]'
                }`}
              >
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 border border-[#110B07]"
                  style={{ backgroundColor: p.color }}
                />
                <span className="whitespace-nowrap">{p.name}</span>
                <span className="font-mono-num text-[11px] text-[#E8A838]">({p.fuel}F)</span>
              </div>
            );
          })}
        </div>

        {/* Zone 3: GM & Audio Controls */}
        <div className="flex items-center gap-2">
          {viewerRole === 'GM' && (
            <>
              <button
                type="button"
                onClick={() => setGmShowHp((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold whitespace-nowrap ${
                  gmShowHp ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                }`}
              >
                {gmShowHp ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                HP Batu
              </button>
              <button
                type="button"
                onClick={() => setShowGmModal(true)}
                className="pixel-btn-wood inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5 text-[#F4C15D]" />
                {ID_STRINGS.gmPanelBtn}
              </button>
            </>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? ID_STRINGS.unmuteAudio : ID_STRINGS.muteAudio}
            onClick={(e) => {
              e.currentTarget.blur();
              const nextMuted = !muted;
              setMuted(nextMuted);
              soundEngine.setMuted(nextMuted);
            }}
            className="pixel-btn-stone p-1.5"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleCloseExtensionWindow();
            }}
            aria-label={ID_STRINGS.extensionCloseWindowLabel}
            className="pixel-btn-rust inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            <span>{ID_STRINGS.extensionCloseBtn}</span>
          </button>
        </div>
      </header>

      {/* Main 3-Column Play Area */}
      <main className="grid min-h-0 flex-1 grid-cols-[258px_1fr_256px] gap-3.5 p-3.5">
        {/* Left: Wooden Roll Log Board */}
        <div className="min-h-0">
          <RollLogPanel rollLog={gameState.rollLog} />
        </div>

        {/* Center: Chiseled Stone Cave Map Viewport */}
        <section className="pixel-stone-panel flex min-h-0 flex-col items-center justify-center p-3">
          <div className="relative flex h-full min-h-0 w-full items-center justify-center">
            <MiningCanvas
              mode="playing"
              state={gameState}
              floor={floor}
              viewerId={viewerId}
              viewerRole={viewerRole}
              gmShowHp={viewerRole === 'GM' && gmShowHp}
              selectedTool={selectedTool}
              pingMode={pingMode}
              canControlTurn={canActAsPlayer}
              lastFeedback={feedback}
              onTileClick={handleTileClick}
              onTilePing={handleTilePing}
            />
          </div>

          {/* Crisp feedback strip below canvas */}
          <div className="mt-2 flex w-full items-center justify-between gap-3 border-t-2 border-[#3D3228] px-1 pt-1.5 text-xs">
            <span
              className={`truncate ${
                feedback?.type === 'error'
                  ? 'font-bold text-[#D4745A]'
                  : feedback?.isShard
                  ? 'font-bold text-[#F4C15D]'
                  : 'text-[#F5E6C8]'
              }`}
            >
              {allOutOfFuel
                ? 'Semua penambang kehabisan bahan bakar. GM dapat mengisi ulang bahan bakar atau mengakhiri sesi.'
                : stairsFound && gameState.stairsApproved && !feedback
                ? ID_STRINGS.stairsClickDescendHint
                : feedback?.message ?? (viewerRole === 'GM' ? ID_STRINGS.gmEndTurnHint : ID_STRINGS.selectAdjacentLitStone)}
            </span>
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                disabled={!canActAsPlayer && viewerRole !== 'GM'}
                onClick={() => setPingMode((prev) => !prev)}
                title="Klik kanan petak atau aktifkan Ping Peta"
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                  pingMode ? 'pixel-btn-lantern' : 'pixel-btn-stone'
                }`}
              >
                <MapPin className="h-3 w-3" />
                {pingMode ? ID_STRINGS.pingMapActive : ID_STRINGS.pingMapBtn}
              </button>
              <span className="font-mono-num text-[11px] font-bold text-[#E8A838]">
                DC {gameState.settings.investigationDc}
              </span>
            </div>
          </div>
        </section>

        {/* Right: Wooden Inventory & Character Board */}
        <div className="min-h-0">
          <InventoryPanel
            player={inspectedInventoryPlayer}
            floorNumber={gameState.floorNumber}
            settings={gameState.settings}
            adjacentPeerCount={
              inspectedInventoryPlayer
                ? getAdjacentTeammates(gameState, inspectedInventoryPlayer.id).length
                : 0
            }
            canEditModifiers={
              Boolean(
                inspectedInventoryPlayer &&
                  (viewerRole === 'GM' || inspectedInventoryPlayer.id === viewerId)
              )
            }
            onChangeModifier={async (pid, field, val) => {
              const base =
                viewerRole === 'GM'
                  ? (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState
                  : latestStateRef.current ?? gameState;
              const target = base.players[pid];
              if (!target) return;
              await commitState(
                {
                  ...base,
                  players: {
                    ...base.players,
                    [pid]: {
                      ...target,
                      [field]: clampModifier(val),
                    },
                  },
                },
                { immediate: true }
              );
            }}
            onOpenImport={() => setShowImportModal(true)}
            onOpenShop={() => setShowShopModal(true)}
            onOpenShare={() => setShowShareModal(true)}
          />
        </div>
      </main>

      {/* Bottom Wooden Mine Plank Hotbar */}
      <footer className="pixel-timber-bar flex flex-wrap items-center justify-between gap-3 border-t-2 px-4 py-2">
        {/* Hotbar Tool Plates */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={viewerRole === 'GM'}
            onClick={() => setSelectedTool('investigasi')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold whitespace-nowrap ${
              selectedTool === 'investigasi' ? 'pixel-btn-lantern' : 'pixel-btn-stone'
            }`}
          >
            <span className="font-mono-num text-[11px] opacity-85">[1]</span>
            <Search className="h-3.5 w-3.5" />
            {ID_STRINGS.actionInvestigate}
          </button>

          <button
            type="button"
            disabled={viewerRole === 'GM'}
            onClick={() => setSelectedTool('tambang')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold whitespace-nowrap ${
              selectedTool === 'tambang' ? 'pixel-btn-lantern' : 'pixel-btn-stone'
            }`}
          >
            <span className="font-mono-num text-[11px] opacity-85">[2]</span>
            <Hammer className="h-3.5 w-3.5" />
            {ID_STRINGS.actionMine}
          </button>
        </div>

        {/* Segmented Pixel Fuel Meter & Turn Counters */}
        <div className="flex max-w-xl flex-1 items-center justify-center gap-3.5">
          <div className="min-w-[235px] flex-1">
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-[#F5E6C8] whitespace-nowrap">
                <Flame className="h-3.5 w-3.5 text-[#E8A838]" />
                {ID_STRINGS.fuelLabel}
              </span>
              <span className="font-mono-num text-[10px] font-bold text-[#F4C15D] whitespace-nowrap">
                {activeFuel}/{activeMaxFuel} · {activeLightRadius.toFixed(1)} {ID_STRINGS.tilesUnit} ({Math.round(activeLightRadius * 5)} ft)
              </span>
            </div>
            <div className="pixel-inset-box grid h-3.5 w-full grid-cols-12 gap-[2px] p-[2px]">
              {Array.from({ length: FUEL_SEGMENTS }, (_, idx) => {
                const filled = idx < litSegments;
                const fillColor =
                  fuelPct > 66 ? '#F4C15D' : fuelPct > 33 ? '#E8A838' : '#B54D38';
                return (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: filled ? fillColor : '#241810',
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs whitespace-nowrap">
            <div className="pixel-inset-box px-2.5 py-1.5">
              <span className="text-[#CBB796]">{ID_STRINGS.movesRemaining}: </span>
              <span className="font-mono-num font-bold text-[#F4C15D]" data-testid="moves-left">
                {gameState.turnMovesLeft}
              </span>
            </div>
            <div className="pixel-inset-box px-2.5 py-1.5">
              <span className="text-[#CBB796]">{ID_STRINGS.actionsRemaining}: </span>
              <span className="font-mono-num font-bold text-[#F4C15D]" data-testid="actions-left">
                {gameState.turnActionsLeft}
              </span>
            </div>
          </div>
        </div>

        {/* End Turn Wooden-Lantern CTA */}
        <button
          type="button"
          disabled={!canEndTurn}
          onClick={handleEndTurn}
          className="pixel-btn-lantern font-display inline-flex items-center gap-2 px-4 py-2 text-xs font-bold whitespace-nowrap"
        >
          <SkipForward className="h-4 w-4" />
          {ID_STRINGS.endTurn}
        </button>
      </footer>

      {/* Modals */}
      {showImportModal && <ImportModal onClose={() => setShowImportModal(false)} />}

      {showShopModal && inspectedInventoryPlayer && (
        <ShopModal
          player={inspectedInventoryPlayer}
          canBuy={
            viewerRole === 'GM' ||
            (canActAsPlayer && inspectedInventoryPlayer.id === gameState.activePlayerId)
          }
          onBuy={async (kind) => {
            const base =
              viewerRole === 'GM'
                ? (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState
                : latestStateRef.current ?? gameState;
            const res = purchaseUpgrade(base, inspectedInventoryPlayer.id, kind);
            setFeedback({ type: res.purchased ? 'info' : 'error', message: res.message });
            if (res.purchased) {
              soundEngine.playUpgrade();
              await commitState(res.state, { immediate: true });
            }
          }}
          onClose={() => setShowShopModal(false)}
        />
      )}

      {showShareModal && inspectedInventoryPlayer && (
        <ShareModal
          sender={inspectedInventoryPlayer}
          adjacentPeers={getAdjacentTeammates(gameState, inspectedInventoryPlayer.id)}
          settings={gameState.settings}
          canShare={
            viewerRole === 'GM' ||
            (canActAsPlayer && inspectedInventoryPlayer.id === gameState.activePlayerId)
          }
          onShare={async (targetId, resource, amount) => {
            const base =
              viewerRole === 'GM'
                ? (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState
                : latestStateRef.current ?? gameState;
            const res = shareResources(
              base,
              inspectedInventoryPlayer.id,
              targetId,
              resource,
              amount
            );
            setFeedback({ type: res.ok ? 'info' : 'error', message: res.message });
            if (res.ok) {
              soundEngine.playShare();
              await commitState(res.state, { immediate: true });
              setShowShareModal(false);
            }
          }}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showGmModal && viewerRole === 'GM' && (
        <GmPanelModal
          state={gameState}
          stairsRevealed={stairsFound}
          hasStairsHint={stairsHintFound}
          gmShowHp={gmShowHp}
          onToggleHpOverlay={() => setGmShowHp((p) => !p)}
          onUpdateSettings={async (nextSettings: GameSettings) => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await commitState({ ...base, settings: nextSettings }, { immediate: true });
          }}
          onApproveStairs={async () => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await commitState(
              { ...base, stairsRevealed: true, stairsApproved: true },
              { immediate: true }
            );
          }}
          onDescendFloor={async (targetFloor) => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await commitState(descendToFloor(base, targetFloor, true), {
              bumpTurnEpoch: true,
              immediate: true,
            });
          }}
          onResetFloor={async () => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await commitState(resetCurrentFloor(base), {
              bumpTurnEpoch: true,
              immediate: true,
            });
          }}
          onSyncParty={() => {
            const base = latestStateRef.current ?? gameState;
            const synced = syncPartyWithReport(base, partyPlayers);
            void commitState(synced.state, { immediate: true });
            return synced.addedCount > 0
              ? `${synced.addedCount} ${ID_STRINGS.gmSyncPartyDone}`
              : ID_STRINGS.gmSyncPartyNone;
          }}
          onEndSession={async () => {
            setShowGmModal(false);
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await commitState({ ...base, sessionPhase: 'summary' }, {
              bumpTurnEpoch: true,
              immediate: true,
            });
          }}
          onReturnToLobby={async () => {
            setShowGmModal(false);
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await adapter.clearLobbyEntries();
            latestLobbyRef.current = {};
            setLobbyEntries({});
            await commitState(closeWaitingRoomToLobby(base, Date.now()), {
              bumpTurnEpoch: true,
              immediate: true,
            });
          }}
          onUpdatePlayer={async (pid, patch) => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            const p = base.players[pid];
            if (!p) return;
            await commitState(
              {
                ...base,
                players: {
                  ...base.players,
                  [pid]: { ...p, ...patch },
                },
              },
              { immediate: true }
            );
          }}
          onAdjustItem={async (pid, item: ItemId, delta) => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            const p = base.players[pid];
            if (!p) return;
            const nextQty = Math.max(0, p.inventory[item] + delta);
            await commitState(
              {
                ...base,
                players: {
                  ...base.players,
                  [pid]: {
                    ...p,
                    inventory: {
                      ...p.inventory,
                      [item]: nextQty,
                    },
                  },
                },
              },
              { immediate: true }
            );
          }}
          onOpenDropSim={() => {
            setShowGmModal(false);
            setShowSimModal(true);
          }}
          onEndActiveTurn={handleEndTurn}
          onClose={() => setShowGmModal(false)}
        />
      )}

      {showSimModal && viewerRole === 'GM' && (
        <DropSimModal
          settings={gameState.settings}
          onApplySettings={async (normalDropRates, hardDropRates) => {
            const base = (await getAuthoritativeLatestState()) ?? latestStateRef.current ?? gameState;
            await commitState(
              {
                ...base,
                settings: {
                  ...base.settings,
                  normalDropRates,
                  hardDropRates,
                },
              },
              { immediate: true }
            );
          }}
          onClose={() => setShowSimModal(false)}
        />
      )}
    </div>
  );
}
