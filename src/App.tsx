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
  isLobbyEntryValidForState,
  isStoneBroken,
  moveActivePlayer,
  openFreshWaitingRoom,
  performInvestigate,
  performMine,
  purchaseUpgrade,
  resetCurrentFloor,
  resumeToWaitingRoom,
  setMapPing,
  shareResources,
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

  useEffect(() => {
    let mounted = true;
    let unsubParty: (() => void) | null = null;
    let unsubState: (() => void) | null = null;
    let unsubLobby: (() => void) | null = null;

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
      setCurrentPlayer(me);
      setPartyPlayers(party);
      setLobbyEntries(existingLobby);
      let savedJoined = readJoinedRoomCode(me.id);

      let initialState: MiningGameState;
      if (existingState && existingState.version === 1) {
        const normalizedExisting: MiningGameState = {
          ...existingState,
          roomCode: normalizeRoomCode(existingState.roomCode ?? ''),
          lobbyJoined: existingState.lobbyJoined ?? {},
          lobbyReady: existingState.lobbyReady ?? {},
        };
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
          initialState = {
            ...createInitialGameState(party, roomCodeToSeed(autoCode), autoCode),
            sessionPhase: 'playing',
          };
          await adapter.setState(initialState);
        } else if (
          initialState.sessionPhase === 'lobby' ||
          initialState.sessionPhase === 'waiting'
        ) {
          initialState = { ...initialState, sessionPhase: 'playing' };
          await adapter.setState(initialState);
        }
        savedJoined = autoCode;
        writeJoinedRoomCode(me.id, autoCode);
      } else if (!existingState && (me.role === 'GM' || adapter.isMock)) {
        await adapter.setState(initialState);
      }

      if (!mounted) return;
      setJoinedRoomCode(savedJoined);
      setGameState(initialState);

      unsubParty = adapter.onPartyChange(async (updatedParty) => {
        if (!mounted) return;
        const updatedMe = await adapter.getCurrentPlayer();
        setCurrentPlayer(updatedMe);
        setPartyPlayers(updatedParty);
        setJoinedRoomCode(readJoinedRoomCode(updatedMe.id));
        setGameState((prev) => (prev ? syncPartyToState(prev, updatedParty) : prev));
      });

      unsubState = adapter.onStateChange((incoming) => {
        if (!mounted) return;
        if (incoming) {
          const normIncoming: MiningGameState = {
            ...incoming,
            roomCode: normalizeRoomCode(incoming.roomCode ?? ''),
            lobbyJoined: incoming.lobbyJoined ?? {},
            lobbyReady: incoming.lobbyReady ?? {},
          };
          setHasSavedProgress(Boolean(normIncoming.roomCode));
          setGameState(normIncoming);
        } else {
          const fresh = createInitialGameState(party, 1337, '');
          setHasSavedProgress(false);
          setJoinedRoomCode('');
          setGameState(fresh);
        }
      });

      unsubLobby = adapter.onLobbyChange((incomingLobby) => {
        if (!mounted) return;
        setLobbyEntries(incomingLobby ?? {});
      });
    })();

    return () => {
      mounted = false;
      unsubParty?.();
      unsubState?.();
      unsubLobby?.();
    };
  }, [adapter, isObrLauncher]);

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
    async (next: MiningGameState) => {
      setGameState(next);
      await adapter.setState(next);
    },
    [adapter]
  );

  const floor = useMemo(() => {
    if (!gameState) return generateFloor(1337, 1);
    return generateFloor(gameState.roomSeed, gameState.floorNumber);
  }, [gameState?.roomSeed, gameState?.floorNumber]);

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
      setLobbyEntries({});
      const next = openFreshWaitingRoom(freshParty, seed, code, Date.now());
      setHasSavedProgress(true);
      await commitState(next);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [adapter, commitState]
  );

  const handleGmContinueRoom = useCallback(async () => {
    if (!gameState) return;
    const [latest, freshParty] = await Promise.all([
      adapter.getState(),
      adapter.getPartyPlayers(),
    ]);
    setPartyPlayers(freshParty);
    await adapter.clearLobbyEntries();
    setLobbyEntries({});
    const next = resumeToWaitingRoom(latest ?? gameState, freshParty, Date.now());
    await commitState(next);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [adapter, gameState, commitState]);

  const handleGmStartExpedition = useCallback(async () => {
    if (!gameState) return;
    const [latestRaw, freshLobby, freshParty] = await Promise.all([
      adapter.getState(),
      adapter.getLobbyEntries(),
      adapter.getPartyPlayers(),
    ]);
    const merged = applyLobbyEntriesToState(latestRaw ?? gameState, freshLobby, freshParty);
    if (!getWaitingRoomReadiness(merged).canStart) return;
    const next = startExpeditionFromWaiting(merged);
    soundEngine.playUpgrade();
    await commitState(next);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [adapter, gameState, commitState]);

  const handleGmCloseWaitingRoom = useCallback(async () => {
    if (!gameState) return;
    const latest = (await adapter.getState()) ?? gameState;
    await adapter.clearLobbyEntries();
    setLobbyEntries({});
    await commitState(closeWaitingRoomToLobby(latest, Date.now()));
  }, [adapter, gameState, commitState]);

  const handlePlayerJoinRoom = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; error?: string }> => {
      const code = normalizeRoomCode(rawCode);
      if (!code) {
        return { ok: false, error: ID_STRINGS.roomErrorEmpty };
      }
      const [latest, freshLobby, me, freshParty] = await Promise.all([
        adapter.getState(),
        adapter.getLobbyEntries(),
        adapter.getCurrentPlayer(),
        adapter.getPartyPlayers(),
      ]);
      const baseState = latest ?? gameState;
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
          setLobbyEntries((prev) => ({ ...prev, [me.id]: entry }));
          await adapter.setPlayerLobbyEntry(entry);
        } else {
          const synced = syncPartyToState(baseState, freshParty);
          if (synced !== baseState) {
            await commitState(synced);
          }
        }
      }
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return { ok: true };
    },
    [adapter, gameState, commitState]
  );

  const handlePlayerToggleReady = useCallback(async () => {
    if (!gameState) return;
    const [latestRaw, freshLobby, me] = await Promise.all([
      adapter.getState(),
      adapter.getLobbyEntries(),
      adapter.getCurrentPlayer(),
    ]);
    const latest = latestRaw ?? gameState;
    if (latest.sessionPhase !== 'waiting' || me.role === 'GM') return;
    const prevEntry = isLobbyEntryValidForState(freshLobby[me.id], latest)
      ? freshLobby[me.id]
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
    setLobbyEntries((prev) => ({ ...prev, [me.id]: entry }));
    soundEngine.playShare();
    await adapter.setPlayerLobbyEntry(entry);
  }, [adapter, gameState]);

  const handleUpdateWaitingModifier = useCallback(
    async (playerId: string, field: 'strMod' | 'invMod', value: number) => {
      if (!gameState) return;
      const [latestRaw, freshLobby, freshParty] = await Promise.all([
        adapter.getState(),
        adapter.getLobbyEntries(),
        adapter.getPartyPlayers(),
      ]);
      const latest = latestRaw ?? gameState;
      const clamped = clampModifier(value);
      if (latest.sessionPhase === 'waiting') {
        const partyMember = freshParty.find((p) => p.id === playerId);
        const existingPlayer = latest.players[playerId];
        if ((partyMember?.role ?? existingPlayer?.role) === 'GM') return;
        const prevEntry = isLobbyEntryValidForState(freshLobby[playerId], latest)
          ? freshLobby[playerId]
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
        setLobbyEntries((prev) => ({ ...prev, [playerId]: entry }));
        await adapter.setPlayerLobbyEntry(entry);
      } else {
        const next = updatePlayerModifiers(latest, playerId, { [field]: clamped });
        await commitState(next);
      }
    },
    [adapter, gameState, commitState]
  );

  const handleMove = useCallback(
    async (dx: number, dy: number) => {
      if (!gameState || !canActAsPlayer) {
        if (gameState?.sessionPhase === 'playing') {
          setFeedback({
            type: 'info',
            message: viewerRole === 'GM' ? ID_STRINGS.gmCannotMovePlayer : ID_STRINGS.notYourTurn,
          });
        }
        return;
      }
      const res = moveActivePlayer(gameState, floor, dx, dy);
      if (res.moved) {
        soundEngine.playStep();
        await commitState(res.state);
      } else if (res.feedback) {
        setFeedback(res.feedback);
      }
    },
    [gameState, canActAsPlayer, viewerRole, floor, commitState]
  );

  const handleTilePing = useCallback(
    async (tx: number, ty: number) => {
      if (!gameState || gameState.sessionPhase !== 'playing' || !currentPlayer) return;
      if (!canActAsPlayer && viewerRole !== 'GM') return;
      const actor = gameState.players[currentPlayer.id] ?? currentPlayer;
      const next = setMapPing(gameState, actor, tx, ty);
      soundEngine.playPing();
      setPingMode(false);
      setFeedback({ type: 'info', message: `${ID_STRINGS.pingSentPrefix} ${actor.name}` });
      await commitState(next);
    },
    [gameState, currentPlayer, canActAsPlayer, viewerRole, commitState]
  );

  const handleTileClick = useCallback(
    async (tx: number, ty: number) => {
      if (!gameState || gameState.sessionPhase !== 'playing') return;

      const clickedStairs =
        tx === floor.stairsPos.x &&
        ty === floor.stairsPos.y &&
        gameState.stairsRevealed &&
        isStoneBroken(gameState, tx, ty);

      if (clickedStairs) {
        if (!gameState.stairsApproved) {
          setFeedback({ type: 'info', message: ID_STRINGS.stairsWaitingApproval });
          return;
        }
        if (!canActAsPlayer && viewerRole !== 'GM') {
          setFeedback({ type: 'error', message: ID_STRINGS.notYourTurn });
          return;
        }
        soundEngine.playUpgrade();
        const descended = descendToFloor(gameState, gameState.floorNumber + 1, false);
        setFeedback({
          type: 'info',
          message: `${ID_STRINGS.floorLabel} ${descended.floorNumber}`,
        });
        await commitState(descended);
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
        const res = performInvestigate(gameState, floor, tx, ty);
        setFeedback(res.feedback);
        if (res.state !== gameState) {
          const latest = res.state.rollLog[0];
          soundEngine.playInvestigate(Boolean(latest?.success));
          await commitState(res.state);
        }
      } else {
        const res = performMine(gameState, floor, tx, ty);
        setFeedback(res.feedback);
        if (res.state !== gameState) {
          if (res.feedback.type === 'shard') {
            const targetStone = floor.tiles[ty]?.[tx]?.stone;
            const isExtraRare = Boolean(targetStone?.isRichVein || res.feedback.nat === 20);
            soundEngine.playRareCrystal(isExtraRare);
          } else if (res.feedback.type === 'break') {
            soundEngine.playBreak();
          } else {
            soundEngine.playCrack(res.feedback.nat === 1);
          }
          await commitState(res.state);
        }
      }
    },
    [gameState, canActAsPlayer, viewerRole, selectedTool, floor, commitState]
  );

  const handleEndTurn = useCallback(async () => {
    if (!gameState || !canEndTurn) return;
    soundEngine.playTurnEnd();
    const prevPlayer = activePlayer;
    const next = endTurn(gameState);
    if (prevPlayer && next.players[prevPlayer.id]?.fuel === 0) {
      setFeedback({ type: 'info', message: `${prevPlayer.name}: ${ID_STRINGS.outOfFuelMsg}` });
    }
    await commitState(next);
  }, [gameState, canEndTurn, activePlayer, commitState]);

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
            onApplySettings={(normalDropRates, hardDropRates) =>
              commitState({
                ...gameState,
                settings: {
                  ...gameState.settings,
                  normalDropRates,
                  hardDropRates,
                },
              })
            }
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
            onReturnToGame={() =>
              commitState({ ...gameState, sessionPhase: 'playing' })
            }
            onStartNewSession={() => commitState(startNewSessionFromCheckpoint(gameState))}
            onCloseWindow={handleCloseExtensionWindow}
          />
        </div>
        {showSimModal && viewerRole === 'GM' && (
          <DropSimModal
            settings={gameState.settings}
            onApplySettings={(normalDropRates, hardDropRates) =>
              commitState({
                ...gameState,
                settings: {
                  ...gameState.settings,
                  normalDropRates,
                  hardDropRates,
                },
              })
            }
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

          {gameState.stairsRevealed && (
            <div className="flex items-center gap-2 border-l-2 border-[#6B4226] pl-3">
              <span className="font-display text-xs font-bold text-[#F4C15D] whitespace-nowrap">
                {ID_STRINGS.stairsRevealed}
              </span>
              {!gameState.stairsApproved ? (
                viewerRole === 'GM' ? (
                  <button
                    type="button"
                    onClick={() => commitState({ ...gameState, stairsApproved: true })}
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
                  onClick={() =>
                    commitState(descendToFloor(gameState, gameState.floorNumber + 1, false))
                  }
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
                : gameState.stairsRevealed && gameState.stairsApproved && !feedback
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
            onChangeModifier={(pid, field, val) => {
              const target = gameState.players[pid];
              if (!target) return;
              commitState({
                ...gameState,
                players: {
                  ...gameState.players,
                  [pid]: {
                    ...target,
                    [field]: clampModifier(val),
                  },
                },
              });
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
          onBuy={(kind) => {
            const res = purchaseUpgrade(gameState, inspectedInventoryPlayer.id, kind);
            setFeedback({ type: res.purchased ? 'info' : 'error', message: res.message });
            if (res.purchased) {
              soundEngine.playUpgrade();
              commitState(res.state);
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
          onShare={(targetId, resource, amount) => {
            const res = shareResources(
              gameState,
              inspectedInventoryPlayer.id,
              targetId,
              resource,
              amount
            );
            setFeedback({ type: res.ok ? 'info' : 'error', message: res.message });
            if (res.ok) {
              soundEngine.playShare();
              commitState(res.state);
              setShowShareModal(false);
            }
          }}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showGmModal && viewerRole === 'GM' && (
        <GmPanelModal
          state={gameState}
          gmShowHp={gmShowHp}
          onToggleHpOverlay={() => setGmShowHp((p) => !p)}
          onUpdateSettings={(nextSettings: GameSettings) =>
            commitState({ ...gameState, settings: nextSettings })
          }
          onApproveStairs={() =>
            commitState({ ...gameState, stairsApproved: true })
          }
          onDescendFloor={(targetFloor) =>
            commitState(descendToFloor(gameState, targetFloor, true))
          }
          onResetFloor={() => commitState(resetCurrentFloor(gameState))}
          onSyncParty={() => {
            const synced = syncPartyWithReport(gameState, partyPlayers);
            commitState(synced.state);
            return synced.addedCount > 0
              ? `${synced.addedCount} ${ID_STRINGS.gmSyncPartyDone}`
              : ID_STRINGS.gmSyncPartyNone;
          }}
          onEndSession={() => {
            setShowGmModal(false);
            commitState({ ...gameState, sessionPhase: 'summary' });
          }}
          onReturnToLobby={() => {
            setShowGmModal(false);
            commitState(closeWaitingRoomToLobby(gameState));
          }}
          onUpdatePlayer={(pid, patch) => {
            const p = gameState.players[pid];
            if (!p) return;
            commitState({
              ...gameState,
              players: {
                ...gameState.players,
                [pid]: { ...p, ...patch },
              },
            });
          }}
          onAdjustItem={(pid, item: ItemId, delta) => {
            const p = gameState.players[pid];
            if (!p) return;
            const nextQty = Math.max(0, p.inventory[item] + delta);
            commitState({
              ...gameState,
              players: {
                ...gameState.players,
                [pid]: {
                  ...p,
                  inventory: {
                    ...p.inventory,
                    [item]: nextQty,
                  },
                },
              },
            });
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
          onApplySettings={(normalDropRates, hardDropRates) =>
            commitState({
              ...gameState,
              settings: {
                ...gameState.settings,
                normalDropRates,
                hardDropRates,
              },
            })
          }
          onClose={() => setShowSimModal(false)}
        />
      )}
    </div>
  );
}
