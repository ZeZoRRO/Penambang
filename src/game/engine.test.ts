import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../config';
import { generateFloor } from './floor';
import { generateRoomCode, normalizeRoomCode, roomCodeToSeed, tileKey } from './rng';
import {
  applyLobbyEntriesToState,
  applyPlayerMovePacket,
  canApplySimListToSettings,
  closeWaitingRoomToLobby,
  compareStateOrder,
  createInitialGameState,
  descendToFloor,
  dropRatesToSimList,
  endTurn,
  findBuiltInDropKeyByLabel,
  getAdjacentTeammates,
  getLightRadius,
  getMiningLevel,
  getTurnControlPermissions,
  getWaitingRoomReadiness,
  hasStairsHintDiscovered,
  isIncomingStateNewer,
  isStairsRevealed,
  joinWaitingRoom,
  moveActivePlayer,
  openFreshWaitingRoom,
  parseCharacterImport,
  performInvestigate,
  performMine,
  pickNewerState,
  purchaseUpgrade,
  runDropListSimulation,
  runDropSimulation,
  setMapPing,
  setPlayerReady,
  shareResources,
  simListToDropRates,
  stampStateRevision,
  startExpeditionFromWaiting,
  syncPartyWithReport,
  updatePlayerModifiers,
} from './engine';
import { MiningGameState } from './types';

function makePlayingState(): MiningGameState {
  const state = createInitialGameState([...CONFIG.MOCK_PLAYERS], 777, 'GUA742');
  return { ...state, sessionPhase: 'playing' };
}

test('floor generation is deterministic for same roomSeed + floorNumber', () => {
  const f1a = generateFloor(1000, 1);
  const f1b = generateFloor(1000, 1);
  const f2 = generateFloor(1000, 2);

  assert.equal(f1a.width, 20);
  assert.equal(f1a.height, 14);
  assert.deepEqual(f1a.stairsPos, f1b.stairsPos);

  let stoneCount = 0;
  let berisiCount = 0;
  let differsFromFloor2 = false;
  for (let y = 0; y < f1a.height; y++) {
    for (let x = 0; x < f1a.width; x++) {
      assert.equal(f1a.tiles[y][x].kind, f1b.tiles[y][x].kind);
      if (f1a.tiles[y][x].kind !== f2.tiles[y][x].kind) differsFromFloor2 = true;
      const st = f1a.tiles[y][x].stone;
      if (st) {
        stoneCount++;
        if (st.isBerisi) berisiCount++;
        assert.ok(st.maxHp >= 10 && st.maxHp <= 15);
      }
    }
  }
  assert.ok(stoneCount > 15 && stoneCount < 120);
  assert.ok(berisiCount > 5);
  assert.equal(differsFromFloor2, true);
  assert.notEqual(f1a.archetype, f2.archetype);

  // Floor 1 spawns at southern glowing cave mouth; Floor 2+ spawns around interior entry stairs
  assert.equal(f1a.tiles[12][8].kind, 'entrance');
  assert.equal(f1a.tiles[13][8].kind, 'entrance');
  for (const sp of f1a.spawnPositions) {
    assert.ok(
      f1a.tiles[sp.y][sp.x].kind === 'entrance' || f1a.tiles[sp.y][sp.x].kind === 'floor'
    );
  }
  assert.equal(f2.tiles[6][4].kind, 'entryStairs');
  for (const sp of f2.spawnPositions) {
    assert.equal(f2.tiles[sp.y][sp.x].kind, 'floor');
  }
});

test('room code normalization, seed hashing, and initial state storage', () => {
  assert.equal(normalizeRoomCode(' gua-742 '), 'GUA742');
  const generated = generateRoomCode(6);
  assert.equal(generated.length, 6);
  assert.match(generated, /^[A-Z0-9]{6}$/);
  assert.equal(roomCodeToSeed('gua742'), roomCodeToSeed('GUA742'));
  assert.notEqual(roomCodeToSeed('GUA742'), roomCodeToSeed('BATU99'));

  const state = createInitialGameState([...CONFIG.MOCK_PLAYERS], roomCodeToSeed('GUA742'), 'gua-742');
  assert.equal(state.roomCode, 'GUA742');
  assert.equal(state.players['mock-p1'].x, 8);
  assert.equal(state.players['mock-p1'].y, 12);
});

test('turn order, movement limit, 2-action limit, and endTurn fuel deduction', () => {
  let state = makePlayingState();
  const floor = generateFloor(state.roomSeed, state.floorNumber);
  assert.equal(state.activePlayerId, 'mock-p1');
  assert.equal(state.turnMovesLeft, 10);
  assert.equal(state.turnActionsLeft, 2);

  // Move north from the Floor 1 cave mouth (8,12) -> (8,11) into the cavern
  const moveNorthRes = moveActivePlayer(state, floor, 0, -1);
  assert.equal(moveNorthRes.moved, true);
  state = moveNorthRes.state;
  assert.equal(state.players['mock-p1'].y, 11);
  assert.equal(state.turnMovesLeft, 9);

  // Move right inside open vestibule (8,11) -> (9,11)
  const moveRightRes = moveActivePlayer(state, floor, 1, 0);
  assert.equal(moveRightRes.moved, true);
  state = moveRightRes.state;
  assert.equal(state.turnMovesLeft, 8);

  // End turn deducts 1 fuel and advances to mock-p2
  state = endTurn(state);
  assert.equal(state.players['mock-p1'].fuel, 19);
  assert.equal(state.activePlayerId, 'mock-p2');
  assert.equal(state.turnMovesLeft, 10);
  assert.equal(state.turnActionsLeft, 2);

  state = endTurn(state);
  assert.equal(state.activePlayerId, 'mock-p3');
  state = endTurn(state);
  assert.equal(state.activePlayerId, 'mock-p1');
});

test('investigation labels stone and grants +2 bonus on success', () => {
  let state = makePlayingState();
  const floor = generateFloor(state.roomSeed, state.floorNumber);

  // Find a stone and place mock-p1 adjacent to it
  let targetStone: { x: number; y: number } | null = null;
  for (let y = 1; y < floor.height - 1; y++) {
    for (let x = 1; x < floor.width - 1; x++) {
      if (floor.tiles[y][x].kind === 'stone' && floor.tiles[y - 1][x].kind === 'floor') {
        targetStone = { x, y };
        state.players['mock-p1'] = { ...state.players['mock-p1'], x, y: y - 1 };
        break;
      }
    }
    if (targetStone) break;
  }
  assert.ok(targetStone);

  // Roll 15 -> 15 + 1 = 16 >= 12 (success)
  const successRes = performInvestigate(state, floor, targetStone.x, targetStone.y, () => 0.72);
  const invSuccess = successRes.state.floorChanges.investigated[tileKey(targetStone.x, targetStone.y)];
  assert.ok(invSuccess);
  assert.equal(invSuccess.hasBonus, true);
  assert.ok(invSuccess.status === 'berisi' || invSuccess.status === 'plain');
  assert.ok(invSuccess.hardness === 'lunak' || invSuccess.hardness === 'keras');
  assert.equal(successRes.state.turnActionsLeft, 1);

  // Roll 2 -> 2 + 1 = 3 < 12 (failure)
  const failRes = performInvestigate(state, floor, targetStone.x, targetStone.y, () => 0.05);
  const invFail = failRes.state.floorChanges.investigated[tileKey(targetStone.x, targetStone.y)];
  assert.equal(invFail.status, 'unclear');
  assert.equal(invFail.hasBonus, false);
});

test('mining: failed hit persists -2 HP across players, Nat 20 breaks + bonus drop, Nat 1 loses 1 extra fuel', () => {
  let state = makePlayingState();
  const floor = generateFloor(state.roomSeed, state.floorNumber);

  // Locate a berisi stone with adjacent floor
  let stonePos: { x: number; y: number } | null = null;
  for (let y = 1; y < floor.height - 1; y++) {
    for (let x = 1; x < floor.width - 1; x++) {
      const tile = floor.tiles[y][x];
      if (tile.kind === 'stone' && tile.stone?.isBerisi && floor.tiles[y - 1][x].kind === 'floor') {
        stonePos = { x, y };
        state.players['mock-p1'] = { ...state.players['mock-p1'], x, y: y - 1 };
        state.players['mock-p2'] = { ...state.players['mock-p2'], x, y: y - 1 };
        break;
      }
    }
    if (stonePos) break;
  }
  assert.ok(stonePos);
  const key = tileKey(stonePos.x, stonePos.y);

  // Nat 1 (rng = 0.0) -> fails to break, deals 2 HP damage, loses 1 extra fuel
  const nat1Res = performMine(state, floor, stonePos.x, stonePos.y, () => 0.0);
  state = nat1Res.state;
  assert.equal(state.floorChanges.damaged[key], 2);
  assert.equal(state.players['mock-p1'].fuel, 19);
  assert.equal(state.floorChanges.broken[key], undefined);

  // Advance to player 2: damage 2 persists!
  state = endTurn(state);
  assert.equal(state.activePlayerId, 'mock-p2');
  assert.equal(state.floorChanges.damaged[key], 2);

  // Nat 20 (rng = 0.99 for d20, then moderate rng for drops)
  let callIdx = 0;
  const seq = [0.99, 0.1, 0.1]; // d20=20, drop1=tumblestone, drop2=tumblestone
  const nat20Res = performMine(state, floor, stonePos.x, stonePos.y, () => seq[callIdx++] ?? 0.1);
  state = nat20Res.state;
  assert.equal(state.floorChanges.broken[key], true);
  assert.equal(state.players['mock-p2'].stonesBroken, 1);
  assert.equal(state.players['mock-p2'].inventory.tumblestone, 2);
});

test('light radius scales with fuel stage and floor depth (15 ft base -> 10 ft min); 0 fuel ends player round', () => {
  let state = makePlayingState();
  const p = state.players['mock-p1'];

  // Floor 1, full fuel (20/20 > 2/3) -> 3 * 1.0 = 3 (15 ft)
  assert.equal(getLightRadius(p, 1, state.settings), 3);
  // Floor 1, mid fuel (10/20 -> 0.5 > 1/3) -> 3 * 0.7 = 2.1 (~10 ft)
  assert.ok(Math.abs(getLightRadius({ ...p, fuel: 10 }, 1, state.settings) - 2.1) < 0.001);
  // Floor 1, low fuel (4/20 -> 0.2 <= 1/3) -> 3 * 0.45 = 1.35
  assert.ok(Math.abs(getLightRadius({ ...p, fuel: 4 }, 1, state.settings) - 1.35) < 0.001);
  // Floor 6, full fuel -> base 2 * 1.0 = 2 (10 ft)
  assert.equal(getLightRadius(p, 6, state.settings), 2);
  // Floor 20, full fuel -> clamped min base 2 * 1.0 = 2 (10 ft)
  assert.equal(getLightRadius(p, 20, state.settings), 2);
  // 0 fuel -> 0 radius
  assert.equal(getLightRadius({ ...p, fuel: 0 }, 1, state.settings), 0);

  // End turn at 1 fuel -> drops to 0 and marks roundEnded = true
  state.players['mock-p1'].fuel = 1;
  state = endTurn(state);
  assert.equal(state.players['mock-p1'].fuel, 0);
  assert.equal(state.players['mock-p1'].roundEnded, true);
  assert.equal(state.activePlayerId, 'mock-p2');
});

test('upgrades, mining level, stairs GM approval, and 5-floor checkpoints', () => {
  let state = makePlayingState();
  state.players['mock-p1'].inventory.ironChunk = 10;
  state.players['mock-p1'].inventory.tumblestone = 10;
  state.players['mock-p1'].stonesBroken = 20;
  assert.equal(getMiningLevel(20), 2);

  const upg = purchaseUpgrade(state, 'mock-p1', 'pickaxe');
  assert.equal(upg.purchased, true);
  assert.equal(upg.state.players['mock-p1'].pickaxeLevel, 1);

  // Stairs cannot descend without reveal + GM approval
  const blocked = descendToFloor(state, 5, false);
  assert.equal(blocked.floorNumber, 1);

  state.stairsRevealed = true;
  state.stairsApproved = true;
  const descended = descendToFloor(state, 5, false);
  assert.equal(descended.floorNumber, 5);
  assert.equal(descended.checkpointFloor, 5);
});

test('10,000-break drop simulation matches configured probability tables within 2.5%', () => {
  const state = makePlayingState();
  const sim = runDropSimulation(state.settings, 10000, 999);

  const pct = (count: number) => (count / sim.trials) * 100;
  // Normal: tumblestone 45%, ironChunk 35%, each shard 4%, nothing 4%
  assert.ok(Math.abs(pct(sim.normal.tumblestone) - 45) < 2.5);
  assert.ok(Math.abs(pct(sim.normal.ironChunk) - 35) < 2.5);
  assert.ok(Math.abs(pct(sim.normal.shardBiru) - 4) < 1.5);
  assert.ok(Math.abs(pct(sim.normal.nothing) - 4) < 1.5);

  // Hard: tumblestone 32%, ironChunk 32%, each shard 8%, nothing 4%
  assert.ok(Math.abs(pct(sim.hard.tumblestone) - 32) < 2.5);
  assert.ok(Math.abs(pct(sim.hard.ironChunk) - 32) < 2.5);
  assert.ok(Math.abs(pct(sim.hard.shardMerah) - 8) < 1.5);
  assert.ok(Math.abs(pct(sim.hard.nothing) - 4) < 1.5);
});

test('parseCharacterImport always returns Format belum didukung', () => {
  const res = parseCharacterImport('{"name":"Ash","str":16}');
  assert.equal(res.ok, false);
  assert.equal(res.message, 'Format belum didukung');
});

test('stairs proximity draft hint and rich crystal vein double drop', () => {
  let state = makePlayingState();
  const floor = generateFloor(state.roomSeed, state.floorNumber);

  const dirs = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
  ];
  const findWalkableNeighbor = (sx: number, sy: number) => {
    for (const d of dirs) {
      const t = floor.tiles[sy + d.dy]?.[sx + d.dx];
      if (t && (t.kind === 'floor' || t.kind === 'step' || t.kind === 'entrance')) {
        return { x: sx + d.dx, y: sy + d.dy };
      }
    }
    return null;
  };

  // Locate a stone near stairs and a rich vein stone with an adjacent walkable tile
  let stairsAdjPos: { x: number; y: number; standX: number; standY: number } | null = null;
  let richVeinPos: { x: number; y: number; standX: number; standY: number } | null = null;
  for (let y = 1; y < floor.height - 1; y++) {
    for (let x = 1; x < floor.width - 1; x++) {
      const tile = floor.tiles[y][x];
      if (tile.kind !== 'stone' || !tile.stone) continue;
      const nb = findWalkableNeighbor(x, y);
      if (!nb) continue;
      if (!richVeinPos && tile.stone.isRichVein) {
        richVeinPos = { x, y, standX: nb.x, standY: nb.y };
      }
      const dist = Math.hypot(x - floor.stairsPos.x, y - floor.stairsPos.y);
      if (!stairsAdjPos && dist <= CONFIG.STAIRS_HINT_RADIUS) {
        stairsAdjPos = { x, y, standX: nb.x, standY: nb.y };
      }
    }
  }
  assert.ok(stairsAdjPos);
  assert.ok(richVeinPos);
  assert.equal(floor.tiles[richVeinPos.y][richVeinPos.x].stone?.hardness, 'keras');
  assert.ok((floor.tiles[richVeinPos.y][richVeinPos.x].stone?.maxHp ?? 0) >= 13);

  // Investigate near stairs -> nearStairs: true & draft hint message
  state.players['mock-p1'] = {
    ...state.players['mock-p1'],
    x: stairsAdjPos.standX,
    y: stairsAdjPos.standY,
  };
  const invRes = performInvestigate(state, floor, stairsAdjPos.x, stairsAdjPos.y, () => 0.8);
  const invEntry = invRes.state.floorChanges.investigated[tileKey(stairsAdjPos.x, stairsAdjPos.y)];
  assert.equal(invEntry.nearStairs, true);
  assert.match(invRes.feedback.message, /hembusan angin/i);

  // Mine rich vein with roll 19 -> breaks & grants 2 drops (base + rich vein bonus)
  state = makePlayingState();
  state.players['mock-p1'] = {
    ...state.players['mock-p1'],
    x: richVeinPos.standX,
    y: richVeinPos.standY,
  };
  let step = 0;
  const rngSeq = [0.9, 0.1, 0.1]; // d20=19 (total 20 > 15), 2 tumblestone drops
  const mineRes = performMine(state, floor, richVeinPos.x, richVeinPos.y, () => rngSeq[step++] ?? 0.1);
  assert.equal(mineRes.state.players['mock-p1'].inventory.tumblestone, 2);
  assert.match(mineRes.feedback.message, /Urat Kristal/i);
});

test('shareResources, map ping, and GM syncPartyWithReport work deterministically', () => {
  let state = makePlayingState();
  // Initially at mouth spawns: (8,12) and (9,12) are distance 1
  const peers = getAdjacentTeammates(state, 'mock-p1');
  assert.ok(peers.some((p) => p.id === 'mock-p2'));

  state.players['mock-p2'].fuel = 10;
  state.players['mock-p1'].inventory.ironChunk = 3;

  const fuelShare = shareResources(state, 'mock-p1', 'mock-p2', 'fuel', 3);
  assert.equal(fuelShare.ok, true);
  assert.equal(fuelShare.state.players['mock-p1'].fuel, 17);
  assert.equal(fuelShare.state.players['mock-p2'].fuel, 13);

  const itemShare = shareResources(fuelShare.state, 'mock-p1', 'mock-p2', 'ironChunk', 2);
  assert.equal(itemShare.ok, true);
  assert.equal(itemShare.state.players['mock-p1'].inventory.ironChunk, 1);
  assert.equal(itemShare.state.players['mock-p2'].inventory.ironChunk, 2);

  // Far player (>1 tile apart) cannot receive share
  state = itemShare.state;
  state.players['mock-p3'].x = 2;
  state.players['mock-p3'].y = 2;
  const blockedShare = shareResources(state, 'mock-p1', 'mock-p3', 'fuel', 1);
  assert.equal(blockedShare.ok, false);

  // Ping updates activePing
  const pinged = setMapPing(state, state.players['mock-p1'], 10, 8, 123456);
  assert.equal(pinged.activePing?.x, 10);
  assert.equal(pinged.activePing?.y, 8);
  assert.equal(pinged.activePing?.playerId, 'mock-p1');

  // Sync party adds late-joining player
  const synced = syncPartyWithReport(pinged, [
    ...CONFIG.MOCK_PLAYERS,
    { id: 'mock-p4', name: 'Dian', color: '#A78BFA', role: 'PLAYER' },
  ]);
  assert.equal(synced.addedCount, 1);
  assert.ok(synced.state.players['mock-p4']);
});

test('waiting room gates GM start until >=1 joined player and all joined players are ready', () => {
  const party = [...CONFIG.MOCK_PLAYERS];
  let state = openFreshWaitingRoom(party, roomCodeToSeed('GUA742'), 'GUA742');
  assert.equal(state.sessionPhase, 'waiting');
  assert.equal(state.roomCode, 'GUA742');

  // 0 joined -> cannot start
  let readiness = getWaitingRoomReadiness(state);
  assert.equal(readiness.joinedCount, 0);
  assert.equal(readiness.canStart, false);
  assert.equal(startExpeditionFromWaiting(state).sessionPhase, 'waiting');

  // Sari joins and adjusts STR/INV -> still not ready
  state = joinWaitingRoom(state, 'mock-p1', party);
  state = updatePlayerModifiers(state, 'mock-p1', { strMod: 4, invMod: 12 }); // inv clamped to 10
  assert.equal(state.players['mock-p1'].strMod, 4);
  assert.equal(state.players['mock-p1'].invMod, 10);
  readiness = getWaitingRoomReadiness(state);
  assert.equal(readiness.joinedCount, 1);
  assert.equal(readiness.readyCount, 0);
  assert.equal(readiness.canStart, false);

  // Sari marks ready -> 1/1 ready -> canStart true
  state = setPlayerReady(state, 'mock-p1', true);
  readiness = getWaitingRoomReadiness(state);
  assert.equal(readiness.readyCount, 1);
  assert.equal(readiness.canStart, true);

  // Raka joins -> now 1/2 ready -> blocks start until Raka is also ready!
  state = joinWaitingRoom(state, 'mock-p2', party);
  readiness = getWaitingRoomReadiness(state);
  assert.equal(readiness.joinedCount, 2);
  assert.equal(readiness.readyCount, 1);
  assert.equal(readiness.canStart, false);
  assert.equal(startExpeditionFromWaiting(state).sessionPhase, 'waiting');

  // Raka marks ready -> 2/2 ready -> canStart true (Candra not joined does not block)
  state = setPlayerReady(state, 'mock-p2', true);
  readiness = getWaitingRoomReadiness(state);
  assert.equal(readiness.joinedCount, 2);
  assert.equal(readiness.readyCount, 2);
  assert.equal(readiness.notJoinedIds.includes('mock-p3'), true);
  assert.equal(readiness.canStart, true);

  // Sari un-readies -> blocks start again
  state = setPlayerReady(state, 'mock-p1', false);
  assert.equal(getWaitingRoomReadiness(state).canStart, false);
  state = setPlayerReady(state, 'mock-p1', true);

  // GM starts expedition -> enters playing with Sari's modified STR=4 preserved
  const started = startExpeditionFromWaiting(state);
  assert.equal(started.sessionPhase, 'playing');
  assert.equal(started.players['mock-p1'].strMod, 4);
  assert.equal(started.players['mock-p1'].invMod, 10);

  // Close waiting room returns to lobby and clears join/ready state
  const closed = closeWaitingRoomToLobby(state);
  assert.equal(closed.sessionPhase, 'lobby');
  assert.deepEqual(closed.lobbyJoined, {});
  assert.deepEqual(closed.lobbyReady, {});
});

test('editable drop simulator supports custom lists, normalization, and safe settings apply', () => {
  const normalBuiltIn = dropRatesToSimList(CONFIG.NORMAL_DROP_RATES, 'n');
  assert.equal(canApplySimListToSettings(normalBuiltIn), true);
  assert.deepEqual(simListToDropRates(normalBuiltIn), CONFIG.NORMAL_DROP_RATES);
  assert.equal(findBuiltInDropKeyByLabel('iron chunk'), 'ironChunk');
  assert.equal(findBuiltInDropKeyByLabel('Nugget'), undefined);

  // Custom non-100% list normalizes proportionally (total 50: Nugget 40 -> 80%, Star Piece 10 -> 20%)
  const customNormal = [
    { id: 'c1', label: 'Nugget', weight: 40 },
    { id: 'c2', label: 'Star Piece', weight: 10 },
  ];
  const customHard = [
    { id: 'h1', label: 'Moon Stone', weight: 25 },
    { id: 'h2', label: 'Rare Candy', weight: 25 },
  ];
  assert.equal(canApplySimListToSettings(customNormal), false);

  const sim = runDropListSimulation(customNormal, customHard, 10000, 999);
  assert.equal(sim.normalTotalWeight, 50);
  assert.equal(sim.hardTotalWeight, 50);
  assert.ok(Math.abs(sim.normal['c1'] / 10000 - 0.8) < 0.02);
  assert.ok(Math.abs(sim.normal['c2'] / 10000 - 0.2) < 0.02);
  assert.ok(Math.abs(sim.hard['h1'] / 10000 - 0.5) < 0.02);
  assert.ok(Math.abs(sim.hard['h2'] / 10000 - 0.5) < 0.02);

  // Duplicate built-in keys or non-100% sum cannot be applied to game settings
  const badSum = normalBuiltIn.map((e, i) => (i === 0 ? { ...e, weight: e.weight + 5 } : e));
  assert.equal(canApplySimListToSettings(badSum), false);

  const dupList = [
    { id: 'd1', label: 'Tumblestone', weight: 50, builtInKey: 'tumblestone' as const },
    { id: 'd2', label: 'Tumblestone', weight: 50, builtInKey: 'tumblestone' as const },
  ];
  assert.equal(canApplySimListToSettings(dupList), false);

  // Subset of built-in keys summing to 100% is valid and zeroes omitted keys
  const subsetValid = [
    { id: 's1', label: 'Tumblestone', weight: 60, builtInKey: 'tumblestone' as const },
    { id: 's2', label: 'Iron Chunk', weight: 40, builtInKey: 'ironChunk' as const },
  ];
  assert.equal(canApplySimListToSettings(subsetValid), true);
  assert.deepEqual(simListToDropRates(subsetValid), {
    tumblestone: 60,
    ironChunk: 40,
    shardBiru: 0,
    shardKuning: 0,
    shardMerah: 0,
    shardHijau: 0,
    nothing: 0,
  });

  // Empty list safely yields 0 counts
  const emptySim = runDropListSimulation([], customHard, 500, 123);
  assert.equal(emptySim.normalTotalWeight, 0);
  assert.deepEqual(emptySim.normal, {});
});

test('GM is never included in player list and atomic lobby entries merge ready state accurately', () => {
  const gmOnlyParty = [{ id: 'obr-gm', name: 'DungeonMaster', color: '#F59E0B', role: 'GM' as const }];
  let state = openFreshWaitingRoom(gmOnlyParty, roomCodeToSeed('ABC123'), 'ABC123', 1000);

  // GM alone -> empty turnOrder and empty players map (never falls back to GM)
  assert.deepEqual(state.turnOrder, []);
  assert.deepEqual(Object.keys(state.players), []);
  assert.equal(getWaitingRoomReadiness(state).canStart, false);

  // Legacy polluted state containing GM inside players/turnOrder/lobbyJoined/lobbyReady gets pruned
  const polluted = {
    ...state,
    players: {
      'obr-gm': {
        id: 'obr-gm',
        name: 'DungeonMaster',
        color: '#F59E0B',
        role: 'GM' as const,
        x: 8,
        y: 12,
        strMod: 1,
        invMod: 1,
        fuel: 20,
        pickaxeLevel: 0,
        lampRadiusLevel: 0,
        lampFuelLevel: 0,
        stonesBroken: 0,
        inventory: { tumblestone: 0, ironChunk: 0, shardBiru: 0, shardKuning: 0, shardMerah: 0, shardHijau: 0 },
        roundEnded: false,
      },
    },
    turnOrder: ['obr-gm'],
    lobbyJoined: { 'obr-gm': true },
    lobbyReady: { 'obr-gm': true },
  };

  // Atomic per-player lobby entries from two players + stale entry + sneaky GM entry
  const lobbyEntries = {
    'obr-gm': {
      roomCode: 'ABC123',
      roomResetAt: 1000,
      playerId: 'obr-gm',
      name: 'DungeonMaster',
      color: '#F59E0B',
      role: 'GM' as const,
      joined: true,
      ready: true,
      strMod: 5,
      invMod: 5,
      updatedAt: 1100,
    },
    'obr-p1': {
      roomCode: 'ABC123',
      roomResetAt: 1000,
      playerId: 'obr-p1',
      name: 'Andi',
      color: '#38BDF8',
      role: 'PLAYER' as const,
      joined: true,
      ready: true,
      strMod: 4,
      invMod: 2,
      updatedAt: 1200,
    },
    'obr-p2': {
      roomCode: 'ABC123',
      roomResetAt: 1000,
      playerId: 'obr-p2',
      name: 'Budi',
      color: '#34D399',
      role: 'PLAYER' as const,
      joined: true,
      ready: false,
      strMod: 1,
      invMod: 5,
      updatedAt: 1201,
    },
    'obr-stale': {
      roomCode: 'ABC123',
      roomResetAt: 500, // older waiting room session!
      playerId: 'obr-stale',
      name: 'Lama',
      color: '#F472B6',
      role: 'PLAYER' as const,
      joined: true,
      ready: true,
      strMod: 1,
      invMod: 1,
      updatedAt: 501,
    },
  };

  // Merge even before OBR.party.getPlayers updates with obr-p2
  const merged = applyLobbyEntriesToState(polluted, lobbyEntries, [
    ...gmOnlyParty,
    { id: 'obr-p1', name: 'Andi', color: '#38BDF8', role: 'PLAYER' as const },
  ]);

  assert.equal(merged.players['obr-gm'], undefined);
  assert.equal(merged.turnOrder.includes('obr-gm'), false);
  assert.equal(merged.players['obr-stale'], undefined);
  assert.deepEqual(merged.turnOrder.sort(), ['obr-p1', 'obr-p2']);
  assert.equal(merged.lobbyReady['obr-p1'], true);
  assert.equal(merged.lobbyReady['obr-p2'], undefined);
  assert.equal(merged.players['obr-p1'].strMod, 4);
  assert.equal(merged.players['obr-p2'].invMod, 5);
  assert.equal(getWaitingRoomReadiness(merged).canStart, false);

  // Now Budi marks ready -> both ready, GM still excluded, GM can start
  const bothReady = applyLobbyEntriesToState(
    merged,
    {
      ...lobbyEntries,
      'obr-p2': { ...lobbyEntries['obr-p2'], ready: true, updatedAt: 1300 },
    },
    gmOnlyParty
  );
  assert.equal(bothReady.players['obr-gm'], undefined);
  assert.equal(getWaitingRoomReadiness(bothReady).readyCount, 2);
  assert.equal(getWaitingRoomReadiness(bothReady).canStart, true);

  const started = startExpeditionFromWaiting(bothReady);
  assert.equal(started.sessionPhase, 'playing');
  assert.equal(started.turnOrder.includes('obr-gm'), false);
  assert.equal(started.players['obr-p1'].strMod, 4);
  assert.equal(started.players['obr-p2'].invMod, 5);
});

test('getTurnControlPermissions restricts GM to ending turns only', () => {
  const state = makePlayingState();
  assert.equal(state.activePlayerId, 'mock-p1');

  // GM (even if viewing with same id as active player) cannot move/act, only end turn
  assert.deepEqual(getTurnControlPermissions(state, 'obr-gm', 'GM', true), {
    canActAsPlayer: false,
    canEndTurn: true,
  });
  assert.deepEqual(getTurnControlPermissions(state, 'mock-p1', 'GM', true), {
    canActAsPlayer: false,
    canEndTurn: true,
  });

  // Active player can act and end turn
  assert.deepEqual(getTurnControlPermissions(state, 'mock-p1', 'PLAYER', true), {
    canActAsPlayer: true,
    canEndTurn: true,
  });

  // Non-active player can neither act nor end turn
  assert.deepEqual(getTurnControlPermissions(state, 'mock-p2', 'PLAYER', true), {
    canActAsPlayer: false,
    canEndTurn: false,
  });

  // Outside playing phase or before gate cleared, nobody can act or end turn
  assert.deepEqual(getTurnControlPermissions({ ...state, sessionPhase: 'waiting' }, 'obr-gm', 'GM', true), {
    canActAsPlayer: false,
    canEndTurn: false,
  });
  assert.deepEqual(getTurnControlPermissions(state, 'mock-p1', 'PLAYER', false), {
    canActAsPlayer: false,
    canEndTurn: false,
  });
  assert.deepEqual(getTurnControlPermissions({ ...state, activePlayerId: null }, 'obr-gm', 'GM', true), {
    canActAsPlayer: false,
    canEndTurn: false,
  });
});

test('versioned sync merges rapid player moves, rejects stale echoes, and prevents GM endTurn undo', () => {
  const base0 = stampStateRevision({ ...makePlayingState(), lobbyResetAt: 1000 }, true, 1000);
  const floor = generateFloor(base0.roomSeed, base0.floorNumber);
  assert.equal(base0.turnEpoch, 1);
  assert.equal(base0.revision, 1);

  // Stale GM copy stuck at revision 1
  const gmStale = base0;

  // Player moves north twice (rev 2, rev 3)
  const move1 = moveActivePlayer(base0, floor, 0, -1);
  assert.equal(move1.moved, true);
  const pRev2 = stampStateRevision(move1.state, false, 1010, base0.revision, base0.turnEpoch);
  const move2 = moveActivePlayer(pRev2, floor, 1, 0);
  assert.equal(move2.moved, true);
  const pRev3 = stampStateRevision(move2.state, false, 1020, pRev2.revision, pRev2.turnEpoch);

  // GM receives move packet rev 2 then rev 3; stale rev 2 echo is ignored
  const gmAfterMove1 = applyPlayerMovePacket(gmStale, {
    roomCode: pRev2.roomCode,
    lobbyResetAt: pRev2.lobbyResetAt ?? 0,
    floorNumber: pRev2.floorNumber,
    turnEpoch: pRev2.turnEpoch ?? 0,
    revision: pRev2.revision ?? 0,
    playerId: 'mock-p1',
    x: pRev2.players['mock-p1'].x,
    y: pRev2.players['mock-p1'].y,
    turnMovesLeft: pRev2.turnMovesLeft,
    updatedAt: 1010,
  });
  assert.ok(gmAfterMove1);
  assert.equal(gmAfterMove1.players['mock-p1'].y, 11);
  assert.equal(gmAfterMove1.turnMovesLeft, 9);

  const gmAfterMove2 = applyPlayerMovePacket(gmAfterMove1, {
    roomCode: pRev3.roomCode,
    lobbyResetAt: pRev3.lobbyResetAt ?? 0,
    floorNumber: pRev3.floorNumber,
    turnEpoch: pRev3.turnEpoch ?? 0,
    revision: pRev3.revision ?? 0,
    playerId: 'mock-p1',
    x: pRev3.players['mock-p1'].x,
    y: pRev3.players['mock-p1'].y,
    turnMovesLeft: pRev3.turnMovesLeft,
    updatedAt: 1020,
  });
  assert.ok(gmAfterMove2);
  assert.equal(gmAfterMove2.players['mock-p1'].x, 9);
  assert.equal(gmAfterMove2.players['mock-p1'].y, 11);
  assert.equal(gmAfterMove2.turnMovesLeft, 8);

  // Late echo of rev 2 is rejected
  const staleEchoRejected = applyPlayerMovePacket(gmAfterMove2, {
    roomCode: pRev2.roomCode,
    lobbyResetAt: pRev2.lobbyResetAt ?? 0,
    floorNumber: pRev2.floorNumber,
    turnEpoch: pRev2.turnEpoch ?? 0,
    revision: pRev2.revision ?? 0,
    playerId: 'mock-p1',
    x: pRev2.players['mock-p1'].x,
    y: pRev2.players['mock-p1'].y,
    turnMovesLeft: pRev2.turnMovesLeft,
    updatedAt: 1010,
  });
  assert.equal(staleEchoRejected, null);
  assert.equal(isIncomingStateNewer(pRev3, pRev2), false);
  assert.equal(compareStateOrder(pRev3, gmStale) > 0, true);

  // Player mines/gains inventory at rev 4
  const pRev4 = stampStateRevision(
    {
      ...pRev3,
      turnActionsLeft: 1,
      players: {
        ...pRev3.players,
        'mock-p1': {
          ...pRev3.players['mock-p1'],
          stonesBroken: 1,
          inventory: { ...pRev3.players['mock-p1'].inventory, tumblestone: 1 },
        },
      },
    },
    false,
    1030,
    pRev3.revision,
    pRev3.turnEpoch
  );

  // GM merges authoritative latest (even if metadata was stuck at gmStale) before ending turn
  const gmBeforeEndTurn = pickNewerState(gmStale, pRev4)!;
  const gmAfterEndTurn = stampStateRevision(
    endTurn(gmBeforeEndTurn),
    true,
    1040,
    gmBeforeEndTurn.revision,
    gmBeforeEndTurn.turnEpoch
  );

  // Turn advanced to mock-p2 with higher turnEpoch, and Sari's position/stone/item are NOT undone!
  assert.equal(gmAfterEndTurn.activePlayerId, 'mock-p2');
  assert.equal(gmAfterEndTurn.turnEpoch, 2);
  assert.equal(gmAfterEndTurn.players['mock-p1'].x, 9);
  assert.equal(gmAfterEndTurn.players['mock-p1'].y, 11);
  assert.equal(gmAfterEndTurn.players['mock-p1'].stonesBroken, 1);
  assert.equal(gmAfterEndTurn.players['mock-p1'].inventory.tumblestone, 1);
  assert.equal(gmAfterEndTurn.players['mock-p1'].fuel, 19);

  // Player accepts GM's higher turnEpoch endTurn cleanly
  assert.equal(isIncomingStateNewer(pRev4, gmAfterEndTurn), true);

  // Any stray move packet from old turnEpoch 1 is rejected after GM ends turn
  const lateMoveAfterEnd = applyPlayerMovePacket(gmAfterEndTurn, {
    roomCode: pRev4.roomCode,
    lobbyResetAt: pRev4.lobbyResetAt ?? 0,
    floorNumber: pRev4.floorNumber,
    turnEpoch: 1,
    revision: 99,
    playerId: 'mock-p1',
    x: 8,
    y: 11,
    turnMovesLeft: 7,
    updatedAt: 1050,
  });
  assert.equal(lateMoveAfterEnd, null);
});

test('isStairsRevealed falls back to broken stairs stone and hasStairsHintDiscovered detects wind hint', () => {
  const state = makePlayingState();
  const floor = generateFloor(state.roomSeed, state.floorNumber);
  const stairsKey = tileKey(floor.stairsPos.x, floor.stairsPos.y);

  assert.equal(isStairsRevealed(state, floor), false);
  assert.equal(hasStairsHintDiscovered(state), false);

  const withHint: MiningGameState = {
    ...state,
    floorChanges: {
      ...state.floorChanges,
      investigated: {
        '1,1': { status: 'plain', hasBonus: true, nearStairs: true },
      },
    },
  };
  assert.equal(hasStairsHintDiscovered(withHint), true);
  assert.equal(isStairsRevealed(withHint, floor), false);

  const brokenStaleFlag: MiningGameState = {
    ...withHint,
    stairsRevealed: false,
    stairsApproved: false,
    floorChanges: {
      ...withHint.floorChanges,
      broken: { [stairsKey]: true },
    },
  };
  assert.equal(isStairsRevealed(brokenStaleFlag, floor), true);

  // Cannot descend before approval
  assert.equal(descendToFloor(brokenStaleFlag, 2, false).floorNumber, 1);

  // Can descend once GM approves even if stairsRevealed boolean lagged
  const approved = { ...brokenStaleFlag, stairsApproved: true };
  assert.equal(descendToFloor(approved, 2, false).floorNumber, 2);
});
