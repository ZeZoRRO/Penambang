import { CONFIG, DropRateConfig } from '../config';
import { ID_STRINGS } from '../i18n/id';
import { generateFloor } from './floor';
import { mulberry32, normalizeRoomCode, tileKey } from './rng';
import {
  ActionFeedback,
  GameSettings,
  GeneratedFloor,
  InventoryMap,
  ItemId,
  MiningGameState,
  PlatformPlayer,
  PlayerLobbyEntry,
  PlayerMovePacket,
  PlayerRole,
  PlayerState,
  RollLogEntry,
} from './types';

export function createEmptyInventory(): InventoryMap {
  return {
    tumblestone: 0,
    ironChunk: 0,
    shardBiru: 0,
    shardKuning: 0,
    shardMerah: 0,
    shardHijau: 0,
  };
}

export function createDefaultSettings(): GameSettings {
  return {
    investigationDc: CONFIG.DEFAULT_INVESTIGATION_DC,
    movePerTurn: CONFIG.DEFAULT_MOVE_PER_TURN,
    baseFuel: CONFIG.DEFAULT_BASE_FUEL,
    startingFloor: 1,
    normalDropRates: { ...CONFIG.NORMAL_DROP_RATES },
    hardDropRates: { ...CONFIG.HARD_DROP_RATES },
  };
}

export function getMiningLevel(stonesBroken: number): number {
  return Math.floor(stonesBroken / CONFIG.STONES_PER_MINING_LEVEL);
}

export function getPickaxeBonus(pickaxeLevel: number): number {
  const found = CONFIG.PICKAXE_UPGRADES.find((u) => u.level === pickaxeLevel);
  return found ? found.bonus : 0;
}

export function getLampRadiusBonus(lampRadiusLevel: number): number {
  const found = CONFIG.LAMP_RADIUS_UPGRADES.find((u) => u.level === lampRadiusLevel);
  return found ? found.bonus : 0;
}

export function getLampFuelBonus(lampFuelLevel: number): number {
  const found = CONFIG.LAMP_FUEL_UPGRADES.find((u) => u.level === lampFuelLevel);
  return found ? found.bonus : 0;
}

export function getPlayerMaxFuel(player: PlayerState, settings: GameSettings): number {
  const miningLvl = getMiningLevel(player.stonesBroken);
  return (
    settings.baseFuel +
    getLampFuelBonus(player.lampFuelLevel) +
    miningLvl * CONFIG.STARTING_FUEL_PER_LEVEL
  );
}

export function getLightRadius(
  player: PlayerState,
  floorNumber: number,
  settings: GameSettings
): number {
  if (player.fuel <= 0) return 0;

  const maxFuel = Math.max(1, getPlayerMaxFuel(player, settings));
  const fuelRatio = player.fuel / maxFuel;

  let stageFactor: number = CONFIG.LIGHT_STAGE_LOW_FACTOR;
  if (fuelRatio > CONFIG.LIGHT_STAGE_HIGH_THRESHOLD) {
    stageFactor = CONFIG.LIGHT_STAGE_HIGH_FACTOR;
  } else if (fuelRatio > CONFIG.LIGHT_STAGE_MID_THRESHOLD) {
    stageFactor = CONFIG.LIGHT_STAGE_MID_FACTOR;
  }

  const floorPenalty = Math.floor((Math.max(1, floorNumber) - 1) / CONFIG.LIGHT_RADIUS_DROP_INTERVAL);
  const baseRadius = Math.max(CONFIG.MIN_LIGHT_RADIUS, CONFIG.BASE_LIGHT_RADIUS - floorPenalty);
  const upgradedRadius = baseRadius + getLampRadiusBonus(player.lampRadiusLevel);

  return upgradedRadius * stageFactor;
}

export function isTileLitForPlayer(
  player: PlayerState,
  tileX: number,
  tileY: number,
  floorNumber: number,
  settings: GameSettings
): boolean {
  const radius = getLightRadius(player, floorNumber, settings);
  if (radius <= 0) return false;
  return Math.hypot(tileX - player.x, tileY - player.y) <= radius + 0.15;
}

export function clampModifier(value: number): number {
  return Math.max(CONFIG.MODIFIER_MIN, Math.min(CONFIG.MODIFIER_MAX, Math.round(value)));
}

export function isShardItem(item: ItemId): boolean {
  return (
    item === 'shardBiru' ||
    item === 'shardKuning' ||
    item === 'shardMerah' ||
    item === 'shardHijau'
  );
}

export function createInitialGameState(
  platformPlayers: PlatformPlayer[],
  roomSeed = 1337,
  roomCode = ''
): MiningGameState {
  const settings = createDefaultSettings();
  const floor = generateFloor(roomSeed, settings.startingFloor);
  const players: Record<string, PlayerState> = {};
  const turnOrder: string[] = [];

  const miners = platformPlayers.filter((p) => p.role === 'PLAYER');

  miners.forEach((p, idx) => {
    const spawn = floor.spawnPositions[idx % floor.spawnPositions.length];
    players[p.id] = {
      id: p.id,
      name: p.name,
      color: p.color,
      role: p.role,
      x: spawn.x,
      y: spawn.y,
      strMod: 1,
      invMod: 1,
      fuel: settings.baseFuel,
      pickaxeLevel: 0,
      lampRadiusLevel: 0,
      lampFuelLevel: 0,
      stonesBroken: 0,
      inventory: createEmptyInventory(),
      roundEnded: false,
    };
    turnOrder.push(p.id);
  });

  return {
    version: 1,
    sessionPhase: 'lobby',
    roomCode: normalizeRoomCode(roomCode),
    roomSeed,
    floorNumber: settings.startingFloor,
    checkpointFloor: settings.startingFloor,
    settings,
    players,
    turnOrder,
    lobbyJoined: {},
    lobbyReady: {},
    activePlayerId: turnOrder[0] ?? null,
    turnMovesLeft: settings.movePerTurn,
    turnActionsLeft: CONFIG.ACTIONS_PER_TURN,
    floorChanges: {
      damaged: {},
      broken: {},
      investigated: {},
    },
    stairsRevealed: false,
    stairsApproved: false,
    rollLog: [],
  };
}

export function syncPartyToState(
  state: MiningGameState,
  platformPlayers: PlatformPlayer[]
): MiningGameState {
  const floor = generateFloor(state.roomSeed, state.floorNumber);
  const gmIds = new Set(
    platformPlayers.filter((p) => p.role === 'GM').map((p) => p.id)
  );
  const miners = platformPlayers.filter((p) => p.role === 'PLAYER');

  const nextPlayers: Record<string, PlayerState> = {};
  for (const [id, existing] of Object.entries(state.players)) {
    if (existing.role === 'GM' || gmIds.has(id)) continue;
    nextPlayers[id] = existing;
  }

  const nextLobbyJoined: Record<string, boolean> = {};
  for (const [id, val] of Object.entries(state.lobbyJoined ?? {})) {
    if (val && !gmIds.has(id) && nextPlayers[id]?.role !== 'GM') {
      nextLobbyJoined[id] = true;
    }
  }

  const nextLobbyReady: Record<string, boolean> = {};
  for (const [id, val] of Object.entries(state.lobbyReady ?? {})) {
    if (val && !gmIds.has(id) && nextPlayers[id]?.role !== 'GM') {
      nextLobbyReady[id] = true;
    }
  }

  const nextTurnOrder: string[] = [];

  miners.forEach((p, idx) => {
    nextTurnOrder.push(p.id);
    if (!nextPlayers[p.id]) {
      const spawn = floor.spawnPositions[idx % floor.spawnPositions.length];
      nextPlayers[p.id] = {
        id: p.id,
        name: p.name,
        color: p.color,
        role: 'PLAYER',
        x: spawn.x,
        y: spawn.y,
        strMod: 1,
        invMod: 1,
        fuel: state.settings.baseFuel,
        pickaxeLevel: 0,
        lampRadiusLevel: 0,
        lampFuelLevel: 0,
        stonesBroken: 0,
        inventory: createEmptyInventory(),
        roundEnded: false,
      };
    } else {
      nextPlayers[p.id] = {
        ...nextPlayers[p.id],
        name: p.name,
        color: p.color,
        role: 'PLAYER',
      };
    }
  });

  // Clean up any joined/ready flags for players who became GM
  for (const id of Object.keys(nextLobbyJoined)) {
    if (gmIds.has(id)) delete nextLobbyJoined[id];
  }
  for (const id of Object.keys(nextLobbyReady)) {
    if (gmIds.has(id)) delete nextLobbyReady[id];
  }

  const activeStillValid =
    state.activePlayerId &&
    nextTurnOrder.includes(state.activePlayerId) &&
    !nextPlayers[state.activePlayerId]?.roundEnded;

  const firstEligible =
    nextTurnOrder.find((id) => !nextPlayers[id]?.roundEnded && nextPlayers[id]?.fuel > 0) ??
    nextTurnOrder[0] ??
    null;

  return {
    ...state,
    players: nextPlayers,
    turnOrder: nextTurnOrder,
    lobbyJoined: nextLobbyJoined,
    lobbyReady: nextLobbyReady,
    activePlayerId: activeStillValid ? state.activePlayerId : firstEligible,
  };
}

export interface WaitingRoomReadiness {
  joinedIds: string[];
  readyIds: string[];
  notJoinedIds: string[];
  joinedCount: number;
  readyCount: number;
  allJoinedReady: boolean;
  canStart: boolean;
}

export function getWaitingRoomReadiness(state: MiningGameState): WaitingRoomReadiness {
  const lobbyJoined = state.lobbyJoined ?? {};
  const lobbyReady = state.lobbyReady ?? {};
  const eligibleIds = state.turnOrder.filter(
    (id) => state.players[id] && state.players[id].role === 'PLAYER'
  );
  const joinedIds = eligibleIds.filter((id) => Boolean(lobbyJoined[id]));
  const readyIds = joinedIds.filter((id) => Boolean(lobbyReady[id]));
  const notJoinedIds = eligibleIds.filter((id) => !lobbyJoined[id]);
  const allJoinedReady = joinedIds.length > 0 && readyIds.length === joinedIds.length;
  return {
    joinedIds,
    readyIds,
    notJoinedIds,
    joinedCount: joinedIds.length,
    readyCount: readyIds.length,
    allJoinedReady,
    canStart: state.sessionPhase === 'waiting' && allJoinedReady,
  };
}

export function isLobbyEntryValidForState(
  entry: PlayerLobbyEntry | undefined,
  state: MiningGameState
): entry is PlayerLobbyEntry {
  if (!entry || entry.role !== 'PLAYER') return false;
  const normStateCode = normalizeRoomCode(state.roomCode);
  const normEntryCode = normalizeRoomCode(entry.roomCode);
  if (!normStateCode || normEntryCode !== normStateCode) return false;
  if (state.lobbyResetAt && (entry.roomResetAt ?? 0) !== state.lobbyResetAt) return false;
  return true;
}

export function applyLobbyEntriesToState(
  state: MiningGameState,
  lobbyEntries: Record<string, PlayerLobbyEntry>,
  platformPlayers: PlatformPlayer[]
): MiningGameState {
  const synced = syncPartyToState(state, platformPlayers);
  if (synced.sessionPhase !== 'waiting') {
    return synced;
  }

  const floor = generateFloor(synced.roomSeed, synced.floorNumber);
  const gmIds = new Set(
    platformPlayers.filter((p) => p.role === 'GM').map((p) => p.id)
  );
  const nextPlayers: Record<string, PlayerState> = { ...synced.players };
  const nextTurnOrder: string[] = [...synced.turnOrder];
  const nextJoined: Record<string, boolean> = { ...(synced.lobbyJoined ?? {}) };
  const nextReady: Record<string, boolean> = { ...(synced.lobbyReady ?? {}) };

  const validEntries = Object.values(lobbyEntries)
    .filter((entry) => isLobbyEntryValidForState(entry, synced) && !gmIds.has(entry.playerId))
    .sort((a, b) => a.playerId.localeCompare(b.playerId));

  for (const entry of validEntries) {
    const pid = entry.playerId;
    if (!nextPlayers[pid]) {
      const spawn = floor.spawnPositions[nextTurnOrder.length % floor.spawnPositions.length];
      nextPlayers[pid] = {
        id: pid,
        name: entry.name || 'Penambang',
        color: entry.color || '#F59E0B',
        role: 'PLAYER',
        x: spawn.x,
        y: spawn.y,
        strMod: clampModifier(entry.strMod),
        invMod: clampModifier(entry.invMod),
        fuel: synced.settings.baseFuel,
        pickaxeLevel: 0,
        lampRadiusLevel: 0,
        lampFuelLevel: 0,
        stonesBroken: 0,
        inventory: createEmptyInventory(),
        roundEnded: false,
      };
    } else {
      nextPlayers[pid] = {
        ...nextPlayers[pid],
        name: entry.name || nextPlayers[pid].name,
        color: entry.color || nextPlayers[pid].color,
        role: 'PLAYER',
        strMod: clampModifier(entry.strMod),
        invMod: clampModifier(entry.invMod),
      };
    }

    if (!nextTurnOrder.includes(pid)) {
      nextTurnOrder.push(pid);
    }

    if (entry.joined) {
      nextJoined[pid] = true;
      nextReady[pid] = Boolean(entry.ready);
    } else {
      delete nextJoined[pid];
      delete nextReady[pid];
    }
  }

  // Final strict guarantee: no GM anywhere in waiting roster or readiness maps
  const cleanOrder = nextTurnOrder.filter((id) => nextPlayers[id]?.role === 'PLAYER' && !gmIds.has(id));
  const cleanJoined: Record<string, boolean> = {};
  const cleanReady: Record<string, boolean> = {};
  for (const id of cleanOrder) {
    if (nextJoined[id]) {
      cleanJoined[id] = true;
      if (nextReady[id]) cleanReady[id] = true;
    }
  }

  const activeStillValid = synced.activePlayerId && cleanOrder.includes(synced.activePlayerId);
  return {
    ...synced,
    players: nextPlayers,
    turnOrder: cleanOrder,
    lobbyJoined: cleanJoined,
    lobbyReady: cleanReady,
    activePlayerId: activeStillValid ? synced.activePlayerId : cleanOrder[0] ?? null,
  };
}

export function openFreshWaitingRoom(
  platformPlayers: PlatformPlayer[],
  roomSeed: number,
  roomCode: string,
  lobbyResetAt = Date.now()
): MiningGameState {
  const fresh = createInitialGameState(platformPlayers, roomSeed, roomCode);
  return {
    ...fresh,
    sessionPhase: 'waiting',
    lobbyJoined: {},
    lobbyReady: {},
    lobbyResetAt,
  };
}

export function resumeToWaitingRoom(
  state: MiningGameState,
  platformPlayers: PlatformPlayer[],
  lobbyResetAt = Date.now()
): MiningGameState {
  const synced = syncPartyToState(state, platformPlayers);
  return {
    ...synced,
    sessionPhase: 'waiting',
    lobbyJoined: {},
    lobbyReady: {},
    lobbyResetAt,
  };
}

export function joinWaitingRoom(
  state: MiningGameState,
  playerId: string,
  platformPlayers: PlatformPlayer[]
): MiningGameState {
  const synced = syncPartyToState(state, platformPlayers);
  if (!synced.players[playerId] || synced.players[playerId].role === 'GM') {
    return synced;
  }
  return {
    ...synced,
    lobbyJoined: {
      ...(synced.lobbyJoined ?? {}),
      [playerId]: true,
    },
    lobbyReady: {
      ...(synced.lobbyReady ?? {}),
      [playerId]: Boolean(synced.lobbyReady?.[playerId]),
    },
  };
}

export function setPlayerReady(
  state: MiningGameState,
  playerId: string,
  ready: boolean
): MiningGameState {
  if (!state.players[playerId] || state.players[playerId].role === 'GM') return state;
  return {
    ...state,
    lobbyJoined: {
      ...(state.lobbyJoined ?? {}),
      [playerId]: true,
    },
    lobbyReady: {
      ...(state.lobbyReady ?? {}),
      [playerId]: ready,
    },
  };
}

export function updatePlayerModifiers(
  state: MiningGameState,
  playerId: string,
  patch: { strMod?: number; invMod?: number }
): MiningGameState {
  const p = state.players[playerId];
  if (!p) return state;
  return {
    ...state,
    players: {
      ...state.players,
      [playerId]: {
        ...p,
        strMod: patch.strMod !== undefined ? clampModifier(patch.strMod) : p.strMod,
        invMod: patch.invMod !== undefined ? clampModifier(patch.invMod) : p.invMod,
      },
    },
  };
}

export function startExpeditionFromWaiting(state: MiningGameState): MiningGameState {
  if (!getWaitingRoomReadiness(state).canStart) {
    return state;
  }
  const cleanOrder = state.turnOrder.filter(
    (id) => state.players[id] && state.players[id].role === 'PLAYER'
  );
  const activeStillValid = state.activePlayerId && cleanOrder.includes(state.activePlayerId);
  return {
    ...state,
    sessionPhase: 'playing',
    turnOrder: cleanOrder,
    activePlayerId: activeStillValid ? state.activePlayerId : cleanOrder[0] ?? null,
  };
}

export function closeWaitingRoomToLobby(
  state: MiningGameState,
  lobbyResetAt = Date.now()
): MiningGameState {
  return {
    ...state,
    sessionPhase: 'lobby',
    lobbyJoined: {},
    lobbyReady: {},
    lobbyResetAt,
  };
}

export function syncPartyWithReport(
  state: MiningGameState,
  platformPlayers: PlatformPlayer[]
): { state: MiningGameState; addedCount: number } {
  const beforeCount = Object.keys(state.players).length;
  const next = syncPartyToState(state, platformPlayers);
  const afterCount = Object.keys(next.players).length;
  return {
    state: next,
    addedCount: Math.max(0, afterCount - beforeCount),
  };
}

export function getAdjacentTeammates(
  state: MiningGameState,
  playerId: string
): PlayerState[] {
  const source = state.players[playerId];
  if (!source) return [];
  return state.turnOrder
    .map((id) => state.players[id])
    .filter(
      (peer): peer is PlayerState =>
        Boolean(peer) &&
        peer.id !== playerId &&
        Math.abs(peer.x - source.x) + Math.abs(peer.y - source.y) <= 1
    );
}

export function shareResources(
  state: MiningGameState,
  fromPlayerId: string,
  toPlayerId: string,
  resource: 'fuel' | ItemId,
  amount = 1
): { state: MiningGameState; ok: boolean; message: string } {
  if (state.sessionPhase !== 'playing') {
    return { state, ok: false, message: ID_STRINGS.notYourTurn };
  }
  const from = state.players[fromPlayerId];
  const to = state.players[toPlayerId];
  if (!from || !to || fromPlayerId === toPlayerId) {
    return { state, ok: false, message: ID_STRINGS.shareNoAdjacent };
  }
  if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 1) {
    return { state, ok: false, message: ID_STRINGS.shareNoAdjacent };
  }
  const qty = Math.max(1, Math.floor(amount));

  if (resource === 'fuel') {
    const toMaxFuel = getPlayerMaxFuel(to, state.settings);
    const maxGiveable = Math.max(0, from.fuel - 1);
    const roomLeft = Math.max(0, toMaxFuel - to.fuel);
    const transfer = Math.min(qty, maxGiveable, roomLeft);
    if (transfer <= 0) {
      return { state, ok: false, message: ID_STRINGS.insufficientMaterials };
    }
    return {
      state: {
        ...state,
        players: {
          ...state.players,
          [from.id]: { ...from, fuel: from.fuel - transfer },
          [to.id]: { ...to, fuel: to.fuel + transfer, roundEnded: false },
        },
      },
      ok: true,
      message: `${ID_STRINGS.shareSuccessPrefix} ${transfer} ${ID_STRINGS.shareFuelOption} ke ${to.name}.`,
    };
  }

  if (from.inventory[resource] < qty) {
    return { state, ok: false, message: ID_STRINGS.insufficientMaterials };
  }

  return {
    state: {
      ...state,
      players: {
        ...state.players,
        [from.id]: {
          ...from,
          inventory: {
            ...from.inventory,
            [resource]: from.inventory[resource] - qty,
          },
        },
        [to.id]: {
          ...to,
          inventory: {
            ...to.inventory,
            [resource]: to.inventory[resource] + qty,
          },
        },
      },
    },
    ok: true,
    message: `${ID_STRINGS.shareSuccessPrefix} ${qty}x ${ID_STRINGS.items[resource]} ke ${to.name}.`,
  };
}

export function setMapPing(
  state: MiningGameState,
  player: { id: string; name: string; color: string },
  x: number,
  y: number,
  now = Date.now()
): MiningGameState {
  return {
    ...state,
    activePing: {
      id: `${now}-${player.id}`,
      x,
      y,
      playerId: player.id,
      playerName: player.name,
      playerColor: player.color,
      createdAt: now,
    },
  };
}

export function isStoneBroken(state: MiningGameState, x: number, y: number): boolean {
  return Boolean(state.floorChanges.broken[tileKey(x, y)]);
}

export function isStairsRevealed(state: MiningGameState, floor: GeneratedFloor): boolean {
  return Boolean(
    state.stairsRevealed || isStoneBroken(state, floor.stairsPos.x, floor.stairsPos.y)
  );
}

export function hasStairsHintDiscovered(state: MiningGameState): boolean {
  return Object.values(state.floorChanges.investigated).some((entry) => Boolean(entry?.nearStairs));
}

export function isTilePassable(
  state: MiningGameState,
  floor: GeneratedFloor,
  x: number,
  y: number
): boolean {
  if (x < 0 || x >= floor.width || y < 0 || y >= floor.height) return false;
  const tile = floor.tiles[y][x];
  if (
    tile.kind === 'void' ||
    tile.kind === 'wall' ||
    tile.kind === 'cliff' ||
    tile.kind === 'water'
  ) {
    return false;
  }
  if (tile.kind === 'stone' && !isStoneBroken(state, x, y)) return false;
  return true;
}

export function moveActivePlayer(
  state: MiningGameState,
  floor: GeneratedFloor,
  dx: number,
  dy: number
): { state: MiningGameState; moved: boolean; feedback?: ActionFeedback } {
  if (state.sessionPhase !== 'playing' || !state.activePlayerId) {
    return { state, moved: false };
  }
  if (Math.abs(dx) + Math.abs(dy) !== 1) {
    return { state, moved: false };
  }
  const player = state.players[state.activePlayerId];
  if (!player || player.roundEnded || player.fuel <= 0) {
    return {
      state,
      moved: false,
      feedback: { type: 'error', message: ID_STRINGS.outOfFuelMsg },
    };
  }
  if (state.turnMovesLeft <= 0) {
    return { state, moved: false };
  }

  const nx = player.x + dx;
  const ny = player.y + dy;
  if (!isTilePassable(state, floor, nx, ny)) {
    return { state, moved: false };
  }

  return {
    state: {
      ...state,
      turnMovesLeft: state.turnMovesLeft - 1,
      players: {
        ...state.players,
        [player.id]: {
          ...player,
          x: nx,
          y: ny,
        },
      },
    },
    moved: true,
  };
}

export function rollD20(rng: () => number = Math.random): number {
  return Math.floor(rng() * 20) + 1;
}

export type DropOutcome =
  | { kind: 'nothing' }
  | { kind: 'item'; item: ItemId; qty: number };

export function rollDropFromTable(
  rates: DropRateConfig,
  rng: () => number = Math.random,
  excludeNothing = false
): DropOutcome {
  const entries: Array<{ key: keyof DropRateConfig; weight: number }> = [
    { key: 'tumblestone', weight: Math.max(0, rates.tumblestone) },
    { key: 'ironChunk', weight: Math.max(0, rates.ironChunk) },
    { key: 'shardBiru', weight: Math.max(0, rates.shardBiru) },
    { key: 'shardKuning', weight: Math.max(0, rates.shardKuning) },
    { key: 'shardMerah', weight: Math.max(0, rates.shardMerah) },
    { key: 'shardHijau', weight: Math.max(0, rates.shardHijau) },
    { key: 'nothing', weight: excludeNothing ? 0 : Math.max(0, rates.nothing) },
  ];

  const totalWeight = entries.reduce((acc, e) => acc + e.weight, 0);
  if (totalWeight <= 0) {
    return { kind: 'nothing' };
  }

  let cursor = rng() * totalWeight;
  let picked: keyof DropRateConfig = 'nothing';
  for (const entry of entries) {
    cursor -= entry.weight;
    if (cursor < 0) {
      picked = entry.key;
      break;
    }
  }

  if (picked === 'nothing') {
    return { kind: 'nothing' };
  }

  if (picked === 'ironChunk') {
    const qtyRange = CONFIG.IRON_CHUNK_MAX_QTY - CONFIG.IRON_CHUNK_MIN_QTY + 1;
    const qty = CONFIG.IRON_CHUNK_MIN_QTY + Math.floor(rng() * qtyRange);
    return { kind: 'item', item: 'ironChunk', qty };
  }

  return { kind: 'item', item: picked as ItemId, qty: 1 };
}

function appendRollLog(rollLog: RollLogEntry[], entry: RollLogEntry): RollLogEntry[] {
  const next = [entry, ...rollLog];
  return next.slice(0, CONFIG.ROLL_LOG_LIMIT);
}

export function performInvestigate(
  state: MiningGameState,
  floor: GeneratedFloor,
  targetX: number,
  targetY: number,
  rng: () => number = Math.random
): { state: MiningGameState; feedback: ActionFeedback } {
  if (state.sessionPhase !== 'playing' || !state.activePlayerId) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.notYourTurn } };
  }
  const player = state.players[state.activePlayerId];
  if (!player || player.roundEnded || player.fuel <= 0) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.outOfFuelMsg } };
  }
  if (state.turnActionsLeft <= 0) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.noActionsLeft } };
  }
  if (Math.abs(targetX - player.x) + Math.abs(targetY - player.y) !== 1) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.needAdjacentStone } };
  }
  const tile = floor.tiles[targetY]?.[targetX];
  if (!tile || tile.kind !== 'stone' || !tile.stone || isStoneBroken(state, targetX, targetY)) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.alreadyBroken } };
  }
  if (!isTileLitForPlayer(player, targetX, targetY, state.floorNumber, state.settings)) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.stoneOutsideLight } };
  }

  const d20 = rollD20(rng);
  const modifier = player.invMod;
  const total = d20 + modifier;
  const success = total >= state.settings.investigationDc;
  const key = tileKey(targetX, targetY);

  const nearStairs =
    !state.stairsRevealed &&
    Math.hypot(targetX - floor.stairsPos.x, targetY - floor.stairsPos.y) <=
      CONFIG.STAIRS_HINT_RADIUS;

  const invResult = success
    ? {
        status: (tile.stone.isBerisi ? 'berisi' : 'plain') as 'berisi' | 'plain',
        hardness: tile.stone.hardness,
        hasBonus: true,
        nearStairs,
        isRichVein: Boolean(tile.stone.isRichVein),
      }
    : {
        status: 'unclear' as const,
        hasBonus: false,
      };

  const baseResultLabel = success
    ? `${tile.stone.isBerisi ? ID_STRINGS.stoneBerisi : ID_STRINGS.stonePlain}${
        tile.stone.isRichVein ? ` (${ID_STRINGS.stoneRichVein})` : ''
      } · ${tile.stone.hardness === 'keras' ? ID_STRINGS.stoneHard : ID_STRINGS.stoneSoft}`
    : ID_STRINGS.stoneUnclear;

  const draftSuffix = success && nearStairs ? ` · ${ID_STRINGS.stairsDraftHint}` : '';
  const resultLabel = `${baseResultLabel}${draftSuffix}`;

  const logEntry: RollLogEntry = {
    id: `${Date.now()}-${Math.floor(rng() * 100000)}`,
    timestamp: Date.now(),
    playerId: player.id,
    playerName: player.name,
    playerColor: player.color,
    action: 'investigasi',
    d20,
    modifier,
    total,
    targetLabel: `DC ${state.settings.investigationDc}`,
    success,
    resultText: `${success ? ID_STRINGS.rollInvestigateSuccess : ID_STRINGS.rollInvestigateFail}: ${resultLabel}`,
  };

  return {
    state: {
      ...state,
      turnActionsLeft: state.turnActionsLeft - 1,
      floorChanges: {
        ...state.floorChanges,
        investigated: {
          ...state.floorChanges.investigated,
          [key]: invResult,
        },
      },
      rollLog: appendRollLog(state.rollLog, logEntry),
    },
    feedback: {
      type: 'investigate',
      tileX: targetX,
      tileY: targetY,
      message: `${ID_STRINGS.actionInvestigate} (${total} vs DC ${state.settings.investigationDc}): ${resultLabel}`,
    },
  };
}

export function performMine(
  state: MiningGameState,
  floor: GeneratedFloor,
  targetX: number,
  targetY: number,
  rng: () => number = Math.random
): { state: MiningGameState; feedback: ActionFeedback } {
  if (state.sessionPhase !== 'playing' || !state.activePlayerId) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.notYourTurn } };
  }
  const player = state.players[state.activePlayerId];
  if (!player || player.roundEnded || player.fuel <= 0) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.outOfFuelMsg } };
  }
  if (state.turnActionsLeft <= 0) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.noActionsLeft } };
  }
  if (Math.abs(targetX - player.x) + Math.abs(targetY - player.y) !== 1) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.needAdjacentStone } };
  }
  const tile = floor.tiles[targetY]?.[targetX];
  if (!tile || tile.kind !== 'stone' || !tile.stone || isStoneBroken(state, targetX, targetY)) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.alreadyBroken } };
  }
  if (!isTileLitForPlayer(player, targetX, targetY, state.floorNumber, state.settings)) {
    return { state, feedback: { type: 'error', message: ID_STRINGS.stoneOutsideLight } };
  }

  const key = tileKey(targetX, targetY);
  const d20 = rollD20(rng);
  const pickaxeBonus = getPickaxeBonus(player.pickaxeLevel);
  const invBonus = state.floorChanges.investigated[key]?.hasBonus
    ? CONFIG.INVESTIGATION_STR_BONUS
    : 0;
  const totalMod = player.strMod + pickaxeBonus + invBonus;
  const total = d20 + totalMod;

  const damageSoFar = state.floorChanges.damaged[key] ?? 0;
  const currentHp = Math.max(1, tile.stone.maxHp - damageSoFar);

  const isNat20 = d20 === 20;
  const isNat1 = d20 === 1;
  const breaks = isNat20 || (!isNat1 && total > currentHp);

  let nextFuel = player.fuel;
  let nextRoundEnded: boolean = player.roundEnded;
  let nextInventory = { ...player.inventory };
  let nextStonesBroken = player.stonesBroken;
  const nextDamaged = { ...state.floorChanges.damaged };
  const nextBroken = { ...state.floorChanges.broken };
  let nextStairsRevealed = state.stairsRevealed;
  let nextActionsLeft = state.turnActionsLeft - 1;

  let resultText = '';
  let feedbackType: ActionFeedback['type'] = 'crack';
  let dropItem: ItemId | undefined;
  let dropQty: number | undefined;
  let shardDropped = false;

  if (breaks) {
    nextBroken[key] = true;
    delete nextDamaged[key];
    nextStonesBroken += 1;
    if (tile.stone.hasStairs) {
      nextStairsRevealed = true;
    }

    const rates =
      tile.stone.hardness === 'keras'
        ? state.settings.hardDropRates
        : state.settings.normalDropRates;

    if (!tile.stone.isBerisi) {
      if (isNat20) {
        // Nat 20 still grants 1 extra item drop from the drop table if stone had nothing, or only berisi?
        // Prompt: "berisi stones only; plain rock drops nothing" & "Natural 20: the stone breaks automatically and drops 1 extra item."
        // Granting 1 bonus drop on Nat 20 for berisi stones (2 drops total) and 1 bonus drop even on plain stone OR plain drops nothing + 1 extra:
        const bonus = rollDropFromTable(rates, rng, true);
        if (bonus.kind === 'item') {
          nextInventory[bonus.item] += bonus.qty;
          dropItem = bonus.item;
          dropQty = bonus.qty;
          shardDropped = isShardItem(bonus.item);
          resultText = `${ID_STRINGS.rollNat20} (+${bonus.qty} ${ID_STRINGS.items[bonus.item]})`;
        } else {
          resultText = `${ID_STRINGS.rollNat20}`;
        }
      } else {
        resultText = `${ID_STRINGS.rollMineBreak} (${ID_STRINGS.rollPlainDrop})`;
      }
    } else {
      const drop1 = rollDropFromTable(rates, rng, false);
      const drops: Array<{ item: ItemId; qty: number }> = [];
      if (drop1.kind === 'item') {
        drops.push({ item: drop1.item, qty: drop1.qty });
      }
      if (tile.stone.isRichVein) {
        const veinDrop = rollDropFromTable(rates, rng, true);
        if (veinDrop.kind === 'item') {
          drops.push({ item: veinDrop.item, qty: veinDrop.qty });
        }
      }
      if (isNat20) {
        const drop2 = rollDropFromTable(rates, rng, true);
        if (drop2.kind === 'item') {
          drops.push({ item: drop2.item, qty: drop2.qty });
        }
      }

      if (drops.length > 0) {
        for (const d of drops) {
          nextInventory[d.item] += d.qty;
          if (isShardItem(d.item)) shardDropped = true;
        }
        dropItem = drops[0].item;
        dropQty = drops.reduce((sum, d) => sum + (d.item === dropItem ? d.qty : 0), 0);
        const dropLabel = drops
          .map((d) => `${d.qty}x ${ID_STRINGS.items[d.item]}`)
          .join(' + ');
        const veinTag = tile.stone.isRichVein ? `[${ID_STRINGS.stoneRichVein}] ` : '';
        resultText = isNat20
          ? `${veinTag}${ID_STRINGS.rollNat20} ${dropLabel}`
          : `${veinTag}${ID_STRINGS.rollMineBreak} ${dropLabel}`;
      } else {
        resultText = `${ID_STRINGS.rollMineBreak} (${ID_STRINGS.rollNothingDrop})`;
      }
    }

    feedbackType = shardDropped ? 'shard' : 'break';
  } else {
    // Stone loses 2 HP permanently; Nat 1 also costs 1 extra lamp fuel
    nextDamaged[key] = damageSoFar + CONFIG.FAILED_MINE_DAMAGE;
    if (isNat1) {
      nextFuel = Math.max(0, nextFuel - CONFIG.NAT1_EXTRA_FUEL_LOSS);
      if (nextFuel === 0) {
        nextRoundEnded = true;
        nextActionsLeft = 0;
      }
      resultText = `${ID_STRINGS.rollNat1} ${ID_STRINGS.rollMineCrack}`;
    } else {
      resultText = ID_STRINGS.rollMineCrack;
    }
    feedbackType = 'crack';
  }

  const logEntry: RollLogEntry = {
    id: `${Date.now()}-${Math.floor(rng() * 100000)}`,
    timestamp: Date.now(),
    playerId: player.id,
    playerName: player.name,
    playerColor: player.color,
    action: 'tambang',
    d20,
    modifier: totalMod,
    total,
    targetLabel:
      tile.stone.hasStairs && breaks
        ? ID_STRINGS.stairsRevealed
        : tile.stone.isRichVein
        ? ID_STRINGS.stoneRichVein
        : 'Batu',
    success: breaks,
    resultText,
    nat: isNat20 ? 20 : isNat1 ? 1 : undefined,
    dropItem,
    dropQty,
    isShardDrop: shardDropped,
  };

  let nextState: MiningGameState = {
    ...state,
    turnActionsLeft: nextActionsLeft,
    stairsRevealed: nextStairsRevealed,
    players: {
      ...state.players,
      [player.id]: {
        ...player,
        fuel: nextFuel,
        roundEnded: nextRoundEnded,
        stonesBroken: nextStonesBroken,
        inventory: nextInventory,
      },
    },
    floorChanges: {
      ...state.floorChanges,
      damaged: nextDamaged,
      broken: nextBroken,
    },
    rollLog: appendRollLog(state.rollLog, logEntry),
  };

  // If Nat 1 dropped fuel to 0, automatically advance turn to next player with fuel
  if (nextRoundEnded) {
    nextState = advanceTurnPointer(nextState, false);
  }

  return {
    state: nextState,
    feedback: {
      type: feedbackType,
      tileX: targetX,
      tileY: targetY,
      message: resultText,
      isShard: shardDropped,
      nat: isNat20 ? 20 : isNat1 ? 1 : undefined,
    },
  };
}

function advanceTurnPointer(state: MiningGameState, deductTurnFuel: boolean): MiningGameState {
  if (!state.activePlayerId || state.turnOrder.length === 0) {
    return state;
  }

  const currentPlayer = state.players[state.activePlayerId];
  const updatedPlayers = { ...state.players };

  if (currentPlayer && deductTurnFuel) {
    const newFuel = Math.max(0, currentPlayer.fuel - CONFIG.FUEL_COST_PER_TURN);
    updatedPlayers[currentPlayer.id] = {
      ...currentPlayer,
      fuel: newFuel,
      roundEnded: newFuel === 0,
    };
  }

  const currentIndex = state.turnOrder.indexOf(state.activePlayerId);
  let nextActiveId: string | null = null;

  for (let offset = 1; offset <= state.turnOrder.length; offset++) {
    const candidateId = state.turnOrder[(currentIndex + offset) % state.turnOrder.length];
    const candidate = updatedPlayers[candidateId];
    if (candidate && !candidate.roundEnded && candidate.fuel > 0) {
      nextActiveId = candidateId;
      break;
    }
  }

  return {
    ...state,
    players: updatedPlayers,
    activePlayerId: nextActiveId,
    turnMovesLeft: state.settings.movePerTurn,
    turnActionsLeft: CONFIG.ACTIONS_PER_TURN,
  };
}

export function getTurnControlPermissions(
  state: MiningGameState,
  viewerId: string,
  viewerRole: PlayerRole,
  isGateCleared = true
): { canActAsPlayer: boolean; canEndTurn: boolean } {
  const isPlaying =
    state.sessionPhase === 'playing' && isGateCleared && Boolean(state.activePlayerId);
  if (!isPlaying) {
    return { canActAsPlayer: false, canEndTurn: false };
  }
  const isActivePlayer = viewerRole === 'PLAYER' && viewerId === state.activePlayerId;
  return {
    canActAsPlayer: isActivePlayer,
    canEndTurn: viewerRole === 'GM' || isActivePlayer,
  };
}

export function stampStateRevision(
  state: MiningGameState,
  bumpTurnEpoch = false,
  now = Date.now(),
  minRevision = 0,
  minTurnEpoch = 0
): MiningGameState {
  const nextEpoch = Math.max(state.turnEpoch ?? 0, minTurnEpoch) + (bumpTurnEpoch ? 1 : 0);
  const nextRevision = Math.max(state.revision ?? 0, minRevision) + 1;
  return {
    ...state,
    turnEpoch: nextEpoch,
    revision: nextRevision,
    updatedAt: now,
  };
}

export function compareStateOrder(a: MiningGameState, b: MiningGameState): number {
  const aReset = a.lobbyResetAt ?? 0;
  const bReset = b.lobbyResetAt ?? 0;
  if (aReset !== bReset) return aReset > bReset ? 1 : -1;

  const aEpoch = a.turnEpoch ?? 0;
  const bEpoch = b.turnEpoch ?? 0;
  if (aEpoch !== bEpoch) return aEpoch > bEpoch ? 1 : -1;

  const aRev = a.revision ?? 0;
  const bRev = b.revision ?? 0;
  if (aRev !== bRev) return aRev > bRev ? 1 : -1;

  const aTs = a.updatedAt ?? 0;
  const bTs = b.updatedAt ?? 0;
  if (aTs !== bTs) return aTs > bTs ? 1 : -1;

  return 0;
}

export function isIncomingStateNewer(
  current: MiningGameState | null,
  incoming: MiningGameState | null
): boolean {
  if (!incoming) return false;
  if (!current) return true;
  if (
    normalizeRoomCode(current.roomCode) !== normalizeRoomCode(incoming.roomCode) &&
    (incoming.lobbyResetAt ?? 0) >= (current.lobbyResetAt ?? 0)
  ) {
    return true;
  }
  return compareStateOrder(incoming, current) > 0;
}

export function pickNewerState(
  current: MiningGameState | null,
  incoming: MiningGameState | null
): MiningGameState | null {
  if (!incoming) return current;
  if (!current) return incoming;
  return isIncomingStateNewer(current, incoming) ? incoming : current;
}

export function applyPlayerMovePacket(
  state: MiningGameState,
  packet: PlayerMovePacket
): MiningGameState | null {
  if (state.sessionPhase !== 'playing') return null;
  if (normalizeRoomCode(state.roomCode) !== normalizeRoomCode(packet.roomCode)) return null;
  if ((state.lobbyResetAt ?? 0) !== (packet.lobbyResetAt ?? 0)) return null;
  if (state.floorNumber !== packet.floorNumber) return null;
  if ((state.turnEpoch ?? 0) !== packet.turnEpoch) return null;
  if (state.activePlayerId !== packet.playerId) return null;
  if (packet.revision <= (state.revision ?? 0)) return null;

  const player = state.players[packet.playerId];
  if (!player || player.role === 'GM' || player.roundEnded || player.fuel <= 0) return null;

  const floor = generateFloor(state.roomSeed, state.floorNumber);
  if (!isTilePassable(state, floor, packet.x, packet.y)) return null;

  return {
    ...state,
    revision: packet.revision,
    updatedAt: packet.updatedAt,
    turnMovesLeft: Math.max(0, Math.min(state.settings.movePerTurn, packet.turnMovesLeft)),
    players: {
      ...state.players,
      [packet.playerId]: {
        ...player,
        x: packet.x,
        y: packet.y,
      },
    },
  };
}

export function endTurn(state: MiningGameState): MiningGameState {
  if (state.sessionPhase !== 'playing') return state;
  return advanceTurnPointer(state, true);
}

export function purchaseUpgrade(
  state: MiningGameState,
  playerId: string,
  kind: 'pickaxe' | 'lampRadius' | 'lampFuel'
): { state: MiningGameState; purchased: boolean; message: string } {
  const player = state.players[playerId];
  if (!player) {
    return { state, purchased: false, message: ID_STRINGS.notYourTurn };
  }

  let nextLevel = 0;
  let costIron = 0;
  let costTumble = 0;

  if (kind === 'pickaxe') {
    nextLevel = player.pickaxeLevel + 1;
    const tier = CONFIG.PICKAXE_UPGRADES.find((u) => u.level === nextLevel);
    if (!tier) return { state, purchased: false, message: ID_STRINGS.maxLevelReached };
    costIron = tier.ironChunk;
    costTumble = tier.tumblestone;
  } else if (kind === 'lampRadius') {
    nextLevel = player.lampRadiusLevel + 1;
    const tier = CONFIG.LAMP_RADIUS_UPGRADES.find((u) => u.level === nextLevel);
    if (!tier) return { state, purchased: false, message: ID_STRINGS.maxLevelReached };
    costIron = tier.ironChunk;
    costTumble = tier.tumblestone;
  } else {
    nextLevel = player.lampFuelLevel + 1;
    const tier = CONFIG.LAMP_FUEL_UPGRADES.find((u) => u.level === nextLevel);
    if (!tier) return { state, purchased: false, message: ID_STRINGS.maxLevelReached };
    costIron = tier.ironChunk;
    costTumble = tier.tumblestone;
  }

  if (player.inventory.ironChunk < costIron || player.inventory.tumblestone < costTumble) {
    return { state, purchased: false, message: ID_STRINGS.insufficientMaterials };
  }

  const nextInventory: InventoryMap = {
    ...player.inventory,
    ironChunk: player.inventory.ironChunk - costIron,
    tumblestone: player.inventory.tumblestone - costTumble,
  };

  let nextFuel = player.fuel;
  if (kind === 'lampFuel') {
    const oldBonus = getLampFuelBonus(player.lampFuelLevel);
    const newBonus = getLampFuelBonus(nextLevel);
    nextFuel += newBonus - oldBonus;
  }

  const updatedPlayer: PlayerState = {
    ...player,
    inventory: nextInventory,
    pickaxeLevel: kind === 'pickaxe' ? nextLevel : player.pickaxeLevel,
    lampRadiusLevel: kind === 'lampRadius' ? nextLevel : player.lampRadiusLevel,
    lampFuelLevel: kind === 'lampFuel' ? nextLevel : player.lampFuelLevel,
    fuel: nextFuel,
    roundEnded: nextFuel > 0 ? false : player.roundEnded,
  };

  return {
    state: {
      ...state,
      players: {
        ...state.players,
        [playerId]: updatedPlayer,
      },
    },
    purchased: true,
    message: ID_STRINGS.upgradeBuy,
  };
}

export function descendToFloor(
  state: MiningGameState,
  targetFloorNumber: number,
  bypassApproval = false
): MiningGameState {
  if (!bypassApproval) {
    const currentFloor = generateFloor(state.roomSeed, state.floorNumber);
    if (!isStairsRevealed(state, currentFloor) || !state.stairsApproved) {
      return state;
    }
  }

  const nextFloorNum = Math.max(1, Math.floor(targetFloorNumber));
  const floor = generateFloor(state.roomSeed, nextFloorNum);
  const nextCheckpoint =
    nextFloorNum % CONFIG.CHECKPOINT_INTERVAL === 0
      ? nextFloorNum
      : state.checkpointFloor;

  const nextPlayers: Record<string, PlayerState> = { ...state.players };
  state.turnOrder.forEach((id, idx) => {
    const p = nextPlayers[id];
    if (!p) return;
    const spawn = floor.spawnPositions[idx % floor.spawnPositions.length];
    const maxFuel = getPlayerMaxFuel(p, state.settings);
    nextPlayers[id] = {
      ...p,
      x: spawn.x,
      y: spawn.y,
      fuel: Math.max(p.fuel, p.roundEnded ? 0 : p.fuel),
      // Keep current fuel if > 0; if starting fresh floor after checkpoint/reset, GM can top up or keep expedition fuel
      // Wait: if someone had 0 fuel, should descending revive or keep? Let's keep fuel as-is unless GM refills or new session starts, OR grant at least 0; wait: if a new floor starts, keeping fuel preserves lamp tension across floors, while starting a new session sets full fuel!
      // Actually if all players ran out of fuel on floor 1 and GM resets/starts new session, maxFuel is restored. On normal stairs descent, keep remaining fuel (capped to maxFuel).
      roundEnded: p.fuel <= 0,
    };
    if (nextPlayers[id].fuel > maxFuel) {
      nextPlayers[id].fuel = maxFuel;
    }
  });

  const firstActive =
    state.turnOrder.find((id) => nextPlayers[id]?.fuel > 0 && !nextPlayers[id]?.roundEnded) ??
    state.turnOrder[0] ??
    null;

  return {
    ...state,
    floorNumber: nextFloorNum,
    checkpointFloor: nextCheckpoint,
    players: nextPlayers,
    activePlayerId: firstActive,
    turnMovesLeft: state.settings.movePerTurn,
    turnActionsLeft: CONFIG.ACTIONS_PER_TURN,
    floorChanges: {
      damaged: {},
      broken: {},
      investigated: {},
    },
    stairsRevealed: false,
    stairsApproved: false,
    activePing: null,
  };
}

export function resetCurrentFloor(state: MiningGameState): MiningGameState {
  const floor = generateFloor(state.roomSeed, state.floorNumber);
  const nextPlayers: Record<string, PlayerState> = { ...state.players };
  state.turnOrder.forEach((id, idx) => {
    const p = nextPlayers[id];
    if (!p) return;
    const spawn = floor.spawnPositions[idx % floor.spawnPositions.length];
    const maxFuel = getPlayerMaxFuel(p, state.settings);
    nextPlayers[id] = {
      ...p,
      x: spawn.x,
      y: spawn.y,
      fuel: maxFuel,
      roundEnded: false,
    };
  });

  return {
    ...state,
    players: nextPlayers,
    activePlayerId: state.turnOrder[0] ?? null,
    turnMovesLeft: state.settings.movePerTurn,
    turnActionsLeft: CONFIG.ACTIONS_PER_TURN,
    floorChanges: {
      damaged: {},
      broken: {},
      investigated: {},
    },
    stairsRevealed: false,
    stairsApproved: false,
    activePing: null,
  };
}

export function startNewSessionFromCheckpoint(state: MiningGameState): MiningGameState {
  const resumeFloor = Math.max(1, state.checkpointFloor || state.settings.startingFloor);
  const floor = generateFloor(state.roomSeed, resumeFloor);
  const nextPlayers: Record<string, PlayerState> = { ...state.players };
  state.turnOrder.forEach((id, idx) => {
    const p = nextPlayers[id];
    if (!p) return;
    const spawn = floor.spawnPositions[idx % floor.spawnPositions.length];
    const maxFuel = getPlayerMaxFuel(p, state.settings);
    nextPlayers[id] = {
      ...p,
      x: spawn.x,
      y: spawn.y,
      fuel: maxFuel,
      roundEnded: false,
    };
  });

  return {
    ...state,
    sessionPhase: 'playing',
    floorNumber: resumeFloor,
    players: nextPlayers,
    activePlayerId: state.turnOrder[0] ?? null,
    turnMovesLeft: state.settings.movePerTurn,
    turnActionsLeft: CONFIG.ACTIONS_PER_TURN,
    floorChanges: {
      damaged: {},
      broken: {},
      investigated: {},
    },
    stairsRevealed: false,
    stairsApproved: false,
    activePing: null,
    rollLog: [],
  };
}

/**
 * Stub importer for poke5e.app character text export.
 * Per specification: MUST return "Format belum didukung". Never guess poke5e.app format.
 */
export function parseCharacterImport(_raw: string): { ok: false; message: string } {
  return {
    ok: false,
    message: 'Format belum didukung',
  };
}

export interface DropSimulationSummary {
  trials: number;
  normal: Record<keyof DropRateConfig, number>;
  hard: Record<keyof DropRateConfig, number>;
}

export function runDropSimulation(
  settings: GameSettings,
  trials = 10000,
  seed = 424242
): DropSimulationSummary {
  const rng = mulberry32(seed);
  const emptyCounts = (): Record<keyof DropRateConfig, number> => ({
    tumblestone: 0,
    ironChunk: 0,
    shardBiru: 0,
    shardKuning: 0,
    shardMerah: 0,
    shardHijau: 0,
    nothing: 0,
  });

  const normal = emptyCounts();
  const hard = emptyCounts();

  for (let i = 0; i < trials; i++) {
    const nOut = rollDropFromTable(settings.normalDropRates, rng, false);
    if (nOut.kind === 'nothing') normal.nothing += 1;
    else normal[nOut.item] += 1;

    const hOut = rollDropFromTable(settings.hardDropRates, rng, false);
    if (hOut.kind === 'nothing') hard.nothing += 1;
    else hard[hOut.item] += 1;
  }

  return { trials, normal, hard };
}

export const BUILT_IN_DROP_KEYS: ReadonlyArray<keyof DropRateConfig> = [
  'tumblestone',
  'ironChunk',
  'shardBiru',
  'shardKuning',
  'shardMerah',
  'shardHijau',
  'nothing',
];

export interface SimDropEntry {
  id: string;
  label: string;
  weight: number;
  builtInKey?: keyof DropRateConfig;
}

export interface DropListSimulationSummary {
  trials: number;
  normal: Record<string, number>;
  hard: Record<string, number>;
  normalTotalWeight: number;
  hardTotalWeight: number;
}

export function getBuiltInDropLabel(key: keyof DropRateConfig): string {
  return key === 'nothing' ? 'Kosong (Nothing)' : ID_STRINGS.items[key];
}

export function findBuiltInDropKeyByLabel(label: string): keyof DropRateConfig | undefined {
  const normalized = label.trim().toLowerCase();
  if (!normalized) return undefined;
  return BUILT_IN_DROP_KEYS.find((k) => getBuiltInDropLabel(k).toLowerCase() === normalized);
}

export function dropRatesToSimList(rates: DropRateConfig, prefix = 'sim'): SimDropEntry[] {
  return BUILT_IN_DROP_KEYS.map((key) => ({
    id: `${prefix}-${key}`,
    label: getBuiltInDropLabel(key),
    weight: Math.max(0, Number(rates[key]) || 0),
    builtInKey: key,
  }));
}

export function getSimListTotalWeight(list: SimDropEntry[]): number {
  let total = 0;
  for (const entry of list) {
    const w = Number(entry.weight);
    if (Number.isFinite(w) && w > 0) total += w;
  }
  return Math.round(total * 100) / 100;
}

export function rollSimDropList(list: SimDropEntry[], rng: () => number): string {
  const valid = list.filter((entry) => Number.isFinite(entry.weight) && entry.weight > 0);
  const total = valid.reduce((acc, entry) => acc + entry.weight, 0);
  if (total <= 0) return '';

  const roll = rng() * total;
  let cursor = 0;
  for (const entry of valid) {
    cursor += entry.weight;
    if (roll < cursor) return entry.id;
  }
  return valid[valid.length - 1].id;
}

export function runDropListSimulation(
  normalList: SimDropEntry[],
  hardList: SimDropEntry[],
  trials = 10000,
  seed = 424242
): DropListSimulationSummary {
  const rng = mulberry32(seed);
  const normal: Record<string, number> = {};
  const hard: Record<string, number> = {};

  for (const entry of normalList) normal[entry.id] = 0;
  for (const entry of hardList) hard[entry.id] = 0;

  const normalTotalWeight = getSimListTotalWeight(normalList);
  const hardTotalWeight = getSimListTotalWeight(hardList);

  for (let i = 0; i < trials; i++) {
    if (normalTotalWeight > 0) {
      const id = rollSimDropList(normalList, rng);
      if (id) normal[id] = (normal[id] ?? 0) + 1;
    }
    if (hardTotalWeight > 0) {
      const id = rollSimDropList(hardList, rng);
      if (id) hard[id] = (hard[id] ?? 0) + 1;
    }
  }

  return {
    trials,
    normal,
    hard,
    normalTotalWeight,
    hardTotalWeight,
  };
}

export function canApplySimListToSettings(list: SimDropEntry[]): boolean {
  if (list.length === 0) return false;
  const seen = new Set<keyof DropRateConfig>();
  let total = 0;

  for (const entry of list) {
    const label = entry.label.trim();
    const w = Number(entry.weight);
    if (!label || !Number.isFinite(w) || w < 0) return false;
    if (!entry.builtInKey || !BUILT_IN_DROP_KEYS.includes(entry.builtInKey)) return false;
    if (getBuiltInDropLabel(entry.builtInKey).toLowerCase() !== label.toLowerCase()) return false;
    if (seen.has(entry.builtInKey)) return false;
    seen.add(entry.builtInKey);
    total += w;
  }

  return Math.abs(total - 100) < 0.001;
}

export function simListToDropRates(list: SimDropEntry[]): DropRateConfig {
  const result: DropRateConfig = {
    tumblestone: 0,
    ironChunk: 0,
    shardBiru: 0,
    shardKuning: 0,
    shardMerah: 0,
    shardHijau: 0,
    nothing: 0,
  };

  for (const entry of list) {
    if (entry.builtInKey && BUILT_IN_DROP_KEYS.includes(entry.builtInKey)) {
      result[entry.builtInKey] = Math.max(0, Number(entry.weight) || 0);
    }
  }

  return result;
}

export function formatSessionSummaryText(state: MiningGameState): string {
  const lines: string[] = [
    `${ID_STRINGS.appTitle} — ${ID_STRINGS.floorLabel} ${state.floorNumber} (${ID_STRINGS.checkpointLabel} ${state.checkpointFloor})`,
    '========================================',
  ];

  for (const id of state.turnOrder) {
    const p = state.players[id];
    if (!p) continue;
    const lvl = getMiningLevel(p.stonesBroken);
    lines.push(`${p.name} (Level Tambang ${lvl}, Batu Pecah: ${p.stonesBroken})`);
    lines.push(
      `  • ${ID_STRINGS.items.tumblestone}: ${p.inventory.tumblestone} | ${ID_STRINGS.items.ironChunk}: ${p.inventory.ironChunk}`
    );
    lines.push(
      `  • ${ID_STRINGS.items.shardBiru}: ${p.inventory.shardBiru} | ${ID_STRINGS.items.shardKuning}: ${p.inventory.shardKuning} | ${ID_STRINGS.items.shardMerah}: ${p.inventory.shardMerah} | ${ID_STRINGS.items.shardHijau}: ${p.inventory.shardHijau}`
    );
  }

  return lines.join('\n');
}
