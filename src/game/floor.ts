import { CONFIG } from '../config';
import { mulberry32, tileKey } from './rng';
import { CaveArchetype, GeneratedFloor, GeneratedTile, TileKind } from './types';

// Floor 1: Players spawn inside the glowing southern cave mouth (mulut goa) and step north into the cave.
const FLOOR1_MOUTH_SPAWNS: Array<{ x: number; y: number }> = [
  { x: 8, y: 12 },
  { x: 9, y: 12 },
  { x: 8, y: 13 },
  { x: 9, y: 13 },
  { x: 8, y: 11 },
  { x: 9, y: 11 },
];

// Floor 2+: Players arrive near the descending entry staircase inside the upper-west cavern chamber.
const DEEPER_STAIR_SPAWNS: Array<{ x: number; y: number }> = [
  { x: 3, y: 5 },
  { x: 5, y: 5 },
  { x: 3, y: 7 },
  { x: 5, y: 7 },
  { x: 4, y: 5 },
  { x: 4, y: 7 },
];

function isEntrySafeZone(x: number, y: number, floorNumber: number): boolean {
  if (floorNumber === 1) {
    return x >= 7 && x <= 10 && y >= 9 && y <= 13;
  }
  return x >= 2 && x <= 6 && y >= 4 && y <= 8;
}

function isWalkableKind(kind: TileKind): boolean {
  return (
    kind === 'floor' ||
    kind === 'step' ||
    kind === 'entrance' ||
    kind === 'entryStairs'
  );
}

function carveOrganicBlob(
  mask: boolean[][],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  width: number,
  height: number,
  rng: () => number
): void {
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const wobble = (rng() - 0.5) * 0.28;
      if (dx * dx + dy * dy + wobble <= 1.0) {
        mask[y][x] = true;
      }
    }
  }
}

/**
 * Generates a deterministic 20x14 mining floor alternating organically between:
 * - 'organic_alcoves': non-rectangular carved cave silhouette surrounded by void (left reference style)
 * - 'cliff_corridors': wider multi-tiered cavern with curving rock ridges & plateaus (right reference style)
 *
 * Floor 1 opens a glowing southern cave mouth ('entrance') at the bottom wall where players spawn before entering.
 * Floor 2+ spawns players around an interior entry stair landing ('entryStairs').
 */
export function generateFloor(roomSeed: number, floorNumber: number): GeneratedFloor {
  const width = CONFIG.GRID_COLS;
  const height = CONFIG.GRID_ROWS;
  const rng = mulberry32((roomSeed + floorNumber) >>> 0);
  rng();
  rng();
  rng();
  rng();

  const seedFlip = Math.floor(mulberry32(roomSeed >>> 0)() * 2);
  const archetype: CaveArchetype =
    ((floorNumber + seedFlip) & 1) === 1 ? 'organic_alcoves' : 'cliff_corridors';

  const tiles: GeneratedTile[][] = [];
  for (let y = 0; y < height; y++) {
    const row: GeneratedTile[] = [];
    for (let x = 0; x < width; x++) {
      row.push({
        x,
        y,
        kind: 'void',
        surface: 'dirt',
      });
    }
    tiles.push(row);
  }

  // 1. Carve walkable cave footprint mask
  const openMask: boolean[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => false)
  );

  if (floorNumber === 1) {
    // Southern vestibule connecting the bottom cave mouth directly into the cavern
    carveOrganicBlob(openMask, 8.5, 9.2, 3.0, 2.6, width, height, rng);
    for (let y = 9; y <= 11; y++) {
      for (let x = 7; x <= 10; x++) {
        openMask[y][x] = true;
      }
    }
    // 2-wide cave mouth passage cutting through the bottom rock wall
    openMask[12][8] = true;
    openMask[12][9] = true;
    openMask[13][8] = true;
    openMask[13][9] = true;
  } else {
    // Interior arrival chamber for Floor 2+
    carveOrganicBlob(openMask, 4.2, 6.2, 3.0, 2.8, width, height, rng);
    for (let y = 5; y <= 7; y++) {
      for (let x = 3; x <= 6; x++) {
        openMask[y][x] = true;
      }
    }
  }

  if (archetype === 'organic_alcoves') {
    const chambers = [
      { cx: 5 + rng() * 2, cy: 3.4 + rng() * 1.2, rx: 3.3, ry: 2.1 },
      { cx: 9.5 + rng() * 2, cy: 6.8 + rng() * 1.4, rx: 3.9, ry: 3.2 },
      { cx: 14.2 + rng() * 1.6, cy: 5.0 + rng() * 2.4, rx: 3.3, ry: 2.9 },
      { cx: 5.0 + rng() * 2.0, cy: 7.4 + rng() * 1.2, rx: 3.0, ry: 2.4 },
    ];
    for (const ch of chambers) {
      carveOrganicBlob(openMask, ch.cx, ch.cy, ch.rx, ch.ry, width, height, rng);
    }

    for (let x = 4; x <= 14; x++) {
      const midY = Math.round(6 + Math.sin(x * 0.45) * 1.3);
      openMask[midY][x] = true;
      openMask[Math.min(height - 3, midY + 1)][x] = true;
    }
  } else {
    // Wider organic cavern silhouette with indented outer corners (right reference map)
    carveOrganicBlob(openMask, 9.5, 6.5, 8.6, 5.8, width, height, rng);
    for (let y = 2; y <= height - 3; y++) {
      for (let x = 2; x <= width - 3; x++) {
        if (rng() < 0.86) openMask[y][x] = true;
      }
    }
    const cornerCuts = [
      { cx: 1.5, cy: 1.5, r: 2.2 + rng() * 1.1 },
      { cx: width - 2.5, cy: 1.5, r: 2.1 + rng() * 1.1 },
      { cx: width - 2.5, cy: height - 2.5, r: 2.4 + rng() * 1.2 },
    ];
    for (const cut of cornerCuts) {
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          if (!isEntrySafeZone(x, y, floorNumber) && Math.hypot(x - cut.cx, y - cut.cy) < cut.r) {
            openMask[y][x] = false;
          }
        }
      }
    }
  }

  // Re-assert Floor 1 cave mouth framing so it stays a crisp 2-wide southern entrance
  if (floorNumber === 1) {
    openMask[12][7] = false;
    openMask[12][10] = false;
    openMask[13][7] = false;
    openMask[13][10] = false;
    openMask[12][8] = true;
    openMask[12][9] = true;
    openMask[13][8] = true;
    openMask[13][9] = true;
  }

  // Fill carved interior as floor, and wrap 8-neighbors of open floor that are void into rocky wall
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (openMask[y][x]) {
        tiles[y][x] = { x, y, kind: 'floor', surface: 'dirt' };
      }
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (openMask[y][x]) continue;
      let touchesOpen = false;
      for (let dy = -1; dy <= 1 && !touchesOpen; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height && openMask[ny][nx]) {
            touchesOpen = true;
            break;
          }
        }
      }
      if (touchesOpen) {
        tiles[y][x] = { x, y, kind: 'wall', surface: 'dirt' };
      }
    }
  }

  // 2. Carve curved/L-shaped interior rocky spurs & raised plateaus
  if (archetype === 'organic_alcoves') {
    const spurX = 8 + Math.floor(rng() * 2);
    for (let y = 2; y <= 5; y++) {
      for (let x = spurX; x <= spurX + 1; x++) {
        if (!isEntrySafeZone(x, y, floorNumber) && tiles[y][x].kind === 'floor') {
          tiles[y][x] = { x, y, kind: 'wall', surface: 'dirt' };
        }
      }
    }

    const px = 13;
    const py = 4;
    const pw = 4;
    const ph = 4;
    const stepX = px + 1 + Math.floor(rng() * 2);
    for (let y = py; y < py + ph; y++) {
      for (let x = px; x < px + pw; x++) {
        if (tiles[y][x].kind !== 'floor' || isEntrySafeZone(x, y, floorNumber)) continue;
        if (y === py + ph - 1) {
          tiles[y][x] = {
            x,
            y,
            kind: x === stepX ? 'step' : 'cliff',
            surface: 'plateau',
          };
        } else {
          tiles[y][x] = { x, y, kind: 'floor', surface: 'plateau' };
        }
      }
    }
  } else {
    const ridge1 = [
      { x: 8, y: 2 },
      { x: 9, y: 2 },
      { x: 10, y: 2 },
      { x: 9, y: 3 },
      { x: 10, y: 3 },
      { x: 11, y: 3 },
      { x: 10, y: 4 },
      { x: 11, y: 4 },
    ];
    for (const pt of ridge1) {
      if (tiles[pt.y]?.[pt.x]?.kind === 'floor' && !isEntrySafeZone(pt.x, pt.y, floorNumber)) {
        tiles[pt.y][pt.x] = { x: pt.x, y: pt.y, kind: 'floor', surface: 'plateau' };
      }
    }
    if (tiles[4]?.[10]?.kind === 'floor') {
      tiles[4][10] = { x: 10, y: 4, kind: 'step', surface: 'plateau' };
    }
    if (tiles[4]?.[11]?.kind === 'floor') {
      tiles[4][11] = { x: 11, y: 4, kind: 'cliff', surface: 'plateau' };
    }
    if (tiles[3]?.[9]?.kind === 'floor') {
      tiles[3][9] = { x: 9, y: 3, kind: 'cliff', surface: 'plateau' };
    }

    const p2x = 12 + Math.floor(rng() * 2);
    const p2y = 7 + Math.floor(rng() * 2);
    const p2StepX = p2x + 1;
    for (let y = p2y; y <= Math.min(height - 3, p2y + 3); y++) {
      for (let x = p2x; x <= Math.min(width - 3, p2x + 4); x++) {
        if (tiles[y][x].kind !== 'floor' || isEntrySafeZone(x, y, floorNumber)) continue;
        if (y === p2y && x === p2x) continue;
        if (y === Math.min(height - 3, p2y + 3)) {
          tiles[y][x] = {
            x,
            y,
            kind: x === p2StepX ? 'step' : 'cliff',
            surface: 'plateau',
          };
        } else {
          tiles[y][x] = { x, y, kind: 'floor', surface: 'plateau' };
        }
      }
    }

    // Small cavern water pool nestled beneath a cliff face
    let placedWater = false;
    for (let y = 3; y < height - 2 && !placedWater; y++) {
      for (let x = 7; x < width - 3 && !placedWater; x++) {
        if (
          tiles[y][x].kind === 'floor' &&
          tiles[y][x].surface === 'dirt' &&
          tiles[y - 1][x].kind === 'cliff' &&
          !isEntrySafeZone(x, y, floorNumber)
        ) {
          tiles[y][x] = { x, y, kind: 'water', surface: 'dirt' };
          if (
            x + 1 < width - 2 &&
            tiles[y][x + 1].kind === 'floor' &&
            tiles[y][x + 1].surface === 'dirt' &&
            !isEntrySafeZone(x + 1, y, floorNumber) &&
            rng() < 0.65
          ) {
            tiles[y][x + 1] = { x: x + 1, y, kind: 'water', surface: 'dirt' };
          }
          placedWater = true;
        }
      }
    }
  }

  // 3. Add cohesive organic sunken dirt hollow patches (solid core + rounded wings)
  const sunkenCx =
    floorNumber === 1
      ? archetype === 'organic_alcoves'
        ? 4 + Math.floor(rng() * 2)
        : 5 + Math.floor(rng() * 2)
      : archetype === 'organic_alcoves'
      ? 4 + Math.floor(rng() * 2)
      : 8 + Math.floor(rng() * 2);
  const sunkenCy = floorNumber === 1 ? 8 : archetype === 'organic_alcoves' ? 8 : 9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = sunkenCx + dx;
      const ty = sunkenCy + dy;
      const t = tiles[ty]?.[tx];
      if (!t || t.kind !== 'floor' || t.surface !== 'dirt') continue;
      const isCore = Math.abs(dx) + Math.abs(dy) <= 1;
      if (isCore || rng() < 0.65) {
        t.sunken = true;
      }
    }
  }

  // 4. Mark special entry tiles (Floor 1 glowing Cave Mouth vs Floor 2+ Entry Stairs)
  let spawnPositions: Array<{ x: number; y: number }>;
  let entrancePos: { x: number; y: number } | undefined;

  if (floorNumber === 1) {
    tiles[12][8] = { x: 8, y: 12, kind: 'entrance', surface: 'dirt' };
    tiles[12][9] = { x: 9, y: 12, kind: 'entrance', surface: 'dirt' };
    tiles[13][8] = { x: 8, y: 13, kind: 'entrance', surface: 'dirt' };
    tiles[13][9] = { x: 9, y: 13, kind: 'entrance', surface: 'dirt' };
    // Ensure cave-mouth wall jambs remain stone walls
    tiles[12][7] = { x: 7, y: 12, kind: 'wall', surface: 'dirt' };
    tiles[12][10] = { x: 10, y: 12, kind: 'wall', surface: 'dirt' };
    tiles[13][7] = { x: 7, y: 13, kind: 'wall', surface: 'dirt' };
    tiles[13][10] = { x: 10, y: 13, kind: 'wall', surface: 'dirt' };
    spawnPositions = FLOOR1_MOUTH_SPAWNS;
    entrancePos = { x: 8, y: 12 };
  } else {
    tiles[6][4] = { x: 4, y: 6, kind: 'entryStairs', surface: 'dirt' };
    spawnPositions = DEEPER_STAIR_SPAWNS;
    entrancePos = { x: 4, y: 6 };
  }

  // 5. Spawn ~35% mineable stones across eligible interior floor tiles
  const stoneCoords: Array<{ x: number; y: number }> = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const tile = tiles[y][x];
      if (tile.kind !== 'floor' || isEntrySafeZone(x, y, floorNumber)) continue;

      const aboveIsStep = y > 1 && tiles[y - 1][x].kind === 'step';
      const belowIsStep = y < height - 2 && tiles[y + 1][x].kind === 'step';
      if (aboveIsStep || belowIsStep) continue;

      if (rng() < CONFIG.STONE_SPAWN_RATIO) {
        const isBerisi = rng() < CONFIG.BERISI_STONE_RATIO;
        const hpRange = CONFIG.STONE_HP_MAX - CONFIG.STONE_HP_MIN + 1;
        const maxHp = CONFIG.STONE_HP_MIN + Math.floor(rng() * hpRange);
        const hardness = maxHp >= CONFIG.HARD_STONE_HP_THRESHOLD ? 'keras' : 'lunak';
        const variant = (Math.floor(rng() * 3) % 3) as 0 | 1 | 2;

        stoneCoords.push({ x, y });
        tiles[y][x] = {
          x,
          y,
          kind: 'stone',
          surface: tile.surface,
          sunken: tile.sunken,
          stone: {
            isBerisi,
            maxHp,
            hardness,
            hasStairs: false,
            variant,
          },
        };
      }
    }
  }

  if (stoneCoords.length === 0) {
    const fallbackX = 6;
    const fallbackY = 5;
    tiles[fallbackY][fallbackX] = {
      x: fallbackX,
      y: fallbackY,
      kind: 'stone',
      surface: tiles[fallbackY][fallbackX].surface,
      stone: {
        isBerisi: true,
        maxHp: 12,
        hardness: 'lunak',
        hasStairs: true,
        variant: 0,
      },
    };
    stoneCoords.push({ x: fallbackX, y: fallbackY });
  }

  // Pick one stone deterministically to hide the stairs far from the entry point
  const primarySpawn = spawnPositions[0];
  const farStones = stoneCoords.filter(
    (s) => Math.hypot(s.x - primarySpawn.x, s.y - primarySpawn.y) >= 5.0
  );
  const stairsPool = farStones.length > 0 ? farStones : stoneCoords;
  const stairsChoice = stairsPool[Math.floor(rng() * stairsPool.length)];
  const chosenTile = tiles[stairsChoice.y][stairsChoice.x];
  if (chosenTile.stone) {
    chosenTile.stone.hasStairs = true;
  }

  ensureStairsReachable(tiles, width, height, primarySpawn, stairsChoice);

  // 6. Mark ~12% of non-stairs berisi stones (min 1 when available) as rare Rich Crystal Veins (Urat Kristal)
  const veinCandidates = stoneCoords.filter((pos) => {
    if (pos.x === stairsChoice.x && pos.y === stairsChoice.y) return false;
    const t = tiles[pos.y]?.[pos.x];
    return t?.kind === 'stone' && Boolean(t.stone?.isBerisi);
  });
  let richVeinCount = 0;
  for (const pos of veinCandidates) {
    if (rng() < CONFIG.RICH_VEIN_RATIO) {
      const st = tiles[pos.y][pos.x].stone!;
      const richHp = Math.max(CONFIG.HARD_STONE_HP_THRESHOLD, st.maxHp);
      tiles[pos.y][pos.x].stone = {
        ...st,
        isRichVein: true,
        maxHp: richHp,
        hardness: 'keras',
      };
      richVeinCount++;
    }
  }
  if (richVeinCount === 0 && veinCandidates.length > 0) {
    const pick = veinCandidates[Math.floor(rng() * veinCandidates.length)];
    const st = tiles[pick.y][pick.x].stone!;
    const richHp = Math.max(CONFIG.HARD_STONE_HP_THRESHOLD, st.maxHp);
    tiles[pick.y][pick.x].stone = {
      ...st,
      isRichVein: true,
      maxHp: richHp,
      hardness: 'keras',
    };
  }

  return {
    width,
    height,
    archetype,
    tiles,
    spawnPositions,
    stairsPos: stairsChoice,
    entrancePos,
  };
}

function ensureStairsReachable(
  tiles: GeneratedTile[][],
  width: number,
  height: number,
  start: { x: number; y: number },
  target: { x: number; y: number }
): void {
  const visited = new Set<string>();
  const queue: Array<{ x: number; y: number }> = [start];
  visited.add(tileKey(start.x, start.y));

  const dirs = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const { dx, dy } of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx <= 0 || nx >= width - 1 || ny < 0 || ny >= height) continue;
      if (nx === target.x && ny === target.y) {
        return;
      }
      const key = tileKey(nx, ny);
      if (visited.has(key)) continue;
      if (isWalkableKind(tiles[ny][nx].kind)) {
        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  let cx = start.x;
  let cy = start.y;
  const carveTile = (x: number, y: number) => {
    const t = tiles[y][x];
    if (t.kind === 'stone' && !t.stone?.hasStairs) {
      tiles[y][x] = { x, y, kind: 'floor', surface: t.surface, sunken: t.sunken };
    } else if (t.kind === 'cliff') {
      tiles[y][x] = { x, y, kind: 'step', surface: t.surface };
    } else if (t.kind === 'wall' || t.kind === 'water' || t.kind === 'void') {
      tiles[y][x] = { x, y, kind: 'floor', surface: 'dirt' };
    }
  };

  while (cy !== target.y) {
    cy += cy < target.y ? 1 : -1;
    if (cx === target.x && cy === target.y) break;
    carveTile(cx, cy);
  }
  while (cx !== target.x) {
    cx += cx < target.x ? 1 : -1;
    if (cx === target.x && cy === target.y) break;
    carveTile(cx, cy);
  }
}
