import React, { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config';
import { getLightRadius, isStoneBroken } from '../game/engine';
import { tileKey } from '../game/rng';
import {
  ActionFeedback,
  ActionTool,
  GeneratedFloor,
  MiningGameState,
  PlayerRole,
} from '../game/types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingCallout {
  active: boolean;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface ShardGlowRing {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  color: string;
}

interface WallLanternSpot {
  x: number;
  y: number;
}

interface MiningCanvasProps {
  mode: 'title' | 'playing';
  state: MiningGameState;
  floor: GeneratedFloor;
  viewerId: string;
  viewerRole: PlayerRole;
  gmShowHp: boolean;
  selectedTool: ActionTool;
  pingMode?: boolean;
  canControlTurn: boolean;
  lastFeedback: ActionFeedback | null;
  onTileClick: (x: number, y: number) => void;
  onTilePing?: (x: number, y: number) => void;
}

const PARTICLE_POOL_SIZE = 120;
const CALLOUT_POOL_SIZE = 12;
const DUST_MOTE_COUNT = 34;

interface SpriteAtlas {
  stones: HTMLCanvasElement[];
  cracks: HTMLCanvasElement[];
  stairs: HTMLCanvasElement;
}

function makeOffscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function hash2(x: number, y: number, salt: number): number {
  let h = (x * 374761393 + y * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function buildTerrainCanvas(floor: GeneratedFloor): {
  canvas: HTMLCanvasElement;
  lanterns: WallLanternSpot[];
} {
  const S = CONFIG.TILE_SIZE;
  const W = floor.width * S;
  const H = floor.height * S;
  const [canvas, ctx] = makeOffscreen(W, H);
  const tiles = floor.tiles;
  const lanterns: WallLanternSpot[] = [];

  const getTile = (tx: number, ty: number) =>
    tx >= 0 && tx < floor.width && ty >= 0 && ty < floor.height ? tiles[ty][tx] : null;
  const isVoid = (tx: number, ty: number) => {
    const t = getTile(tx, ty);
    return !t || t.kind === 'void';
  };
  const isWall = (tx: number, ty: number) => getTile(tx, ty)?.kind === 'wall';
  const isOpen = (tx: number, ty: number) => {
    const t = getTile(tx, ty);
    return Boolean(t && t.kind !== 'void' && t.kind !== 'wall');
  };
  const isPlateauMass = (tx: number, ty: number) => {
    const t = getTile(tx, ty);
    return Boolean(t && (t.surface === 'plateau' || t.kind === 'cliff' || t.kind === 'step'));
  };

  // Base deep underground cavern fill (#1A120B)
  ctx.fillStyle = '#1A120B';
  ctx.fillRect(0, 0, W, H);

  // Pass 1: Warm dark packed Stardew Mine dirt across all open cavern tiles
  for (let y = 0; y < floor.height; y++) {
    for (let x = 0; x < floor.width; x++) {
      const tile = tiles[y][x];
      if (tile.kind === 'void' || tile.kind === 'wall') continue;

      const px = x * S;
      const py = y * S;
      ctx.fillStyle = '#38271B';
      ctx.fillRect(px, py, S, S);

      // Warm soil mottling (#2C1E14 / #463222)
      const h1 = hash2(x, y, 11);
      const h2 = hash2(x, y, 23);
      const h3 = hash2(x, y, 37);

      if (h1 < 0.55) {
        ctx.fillStyle = '#463222';
        const ox = Math.floor(h2 * 18) + 2;
        const oy = Math.floor(h3 * 18) + 2;
        ctx.fillRect(px + ox, py + oy, 9, 5);
        ctx.fillRect(px + ox + 2, py + oy - 1, 5, 7);
      } else {
        ctx.fillStyle = '#2C1E14';
        const ox = Math.floor(h2 * 16) + 3;
        const oy = Math.floor(h3 * 16) + 3;
        ctx.fillRect(px + ox, py + oy, 8, 5);
      }

      // Scattered pebbles & warm dirt grit
      if (hash2(x, y, 53) < 0.24 && tile.surface === 'dirt' && !tile.sunken && tile.kind === 'floor') {
        const cx = px + 7 + Math.floor(hash2(x, y, 61) * 14);
        const cy = py + 7 + Math.floor(hash2(x, y, 71) * 14);
        ctx.fillStyle = '#5C4A3A';
        ctx.fillRect(cx, cy, 6, 4);
        ctx.fillRect(cx + 1, cy - 1, 4, 6);
        ctx.fillStyle = '#2C1E14';
        ctx.fillRect(cx + 2, cy + 2, 3, 2);
        ctx.fillStyle = '#7A634E';
        ctx.fillRect(cx + 1, cy, 2, 1);
      } else if (hash2(x, y, 89) < 0.45) {
        const sx = px + 4 + Math.floor(hash2(x, y, 97) * 22);
        const sy = py + 4 + Math.floor(hash2(x, y, 101) * 22);
        ctx.fillStyle = '#241810';
        ctx.fillRect(sx, sy, 3, 2);
      }
    }
  }

  // Pass 1b: Recessed sunken dirt hollows (tile.sunken)
  for (let y = 0; y < floor.height; y++) {
    for (let x = 0; x < floor.width; x++) {
      const tile = tiles[y][x];
      if (!tile.sunken || tile.kind === 'void' || tile.kind === 'wall') continue;
      const px = x * S;
      const py = y * S;

      const sN = Boolean(getTile(x, y - 1)?.sunken);
      const sS = Boolean(getTile(x, y + 1)?.sunken);
      const sW = Boolean(getTile(x - 1, y)?.sunken);
      const sE = Boolean(getTile(x + 1, y)?.sunken);

      const left = sW ? 0 : 4;
      const right = sE ? S : S - 4;
      const top = sN ? 0 : 4;
      const bottom = sS ? S : S - 4;
      const rw = right - left;
      const rh = bottom - top;

      ctx.fillStyle = '#281B12';
      ctx.fillRect(px + left, py + top, rw, rh);

      if (!sN) {
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + left, py + top, rw, 2);
        ctx.fillStyle = '#22160E';
        ctx.fillRect(px + left, py + top + 2, rw, 2);
      }
      if (!sS) {
        ctx.fillStyle = '#4F3927';
        ctx.fillRect(px + left, py + bottom - 1, rw, 2);
        ctx.fillStyle = '#1E140D';
        ctx.fillRect(px + left, py + bottom - 2, rw, 1);
      }
      if (!sW) {
        ctx.fillStyle = '#1D130C';
        ctx.fillRect(px + left, py + top, 2, rh);
      }
      if (!sE) {
        ctx.fillStyle = '#22170F';
        ctx.fillRect(px + right - 2, py + top, 2, rh);
      }

      for (let ry = top + 3; ry < bottom - 3; ry += 5) {
        const waveShift = ((y * 3 + Math.floor(ry / 5)) & 1) * 4;
        for (let rx = left + 2; rx < right - 4; rx += 8) {
          const segW = Math.min(5, right - 2 - rx);
          if (segW <= 1) break;
          ctx.fillStyle = '#332318';
          ctx.fillRect(px + rx, py + ry + (waveShift > 0 ? 1 : 0), segW, 1);
          ctx.fillStyle = '#1E140D';
          ctx.fillRect(px + rx + 1, py + ry + 1 + (waveShift > 0 ? 1 : 0), Math.max(1, segW - 1), 1);
        }
      }
    }
  }

  // Pass 2: Warm stone plateaus (#3D3228 / #5C4A3A), cliffs, wooden mine steps, mineral water, timbered mine entrance
  for (let y = 0; y < floor.height; y++) {
    for (let x = 0; x < floor.width; x++) {
      const tile = tiles[y][x];
      if (tile.kind === 'void' || tile.kind === 'wall') continue;

      const px = x * S;
      const py = y * S;

      if (tile.surface === 'plateau' && tile.kind !== 'cliff' && tile.kind !== 'step') {
        const pN = isPlateauMass(x, y - 1) || isWall(x, y - 1);
        const pS = isPlateauMass(x, y + 1) || isWall(x, y + 1);
        const pW = isPlateauMass(x - 1, y) || isWall(x - 1, y);
        const pE = isPlateauMass(x + 1, y) || isWall(x + 1, y);

        ctx.fillStyle = '#524234';
        ctx.fillRect(px, py, S, S);

        const h1 = hash2(x, y, 131);
        const h2 = hash2(x, y, 149);
        ctx.fillStyle = '#5C4A3A';
        ctx.fillRect(px + 4 + Math.floor(h1 * 14), py + 4 + Math.floor(h2 * 14), 8, 5);
        ctx.fillStyle = '#3D3228';
        ctx.fillRect(px + 14 - Math.floor(h2 * 8), py + 16 - Math.floor(h1 * 8), 7, 4);
        ctx.fillStyle = '#2E251D';
        ctx.fillRect(px + 6 + Math.floor(h2 * 18), py + 6 + Math.floor(h1 * 18), 3, 2);

        if (!pN) {
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px, py, S, 2);
          ctx.fillStyle = '#735D4B';
          ctx.fillRect(px + (pW ? 0 : 2), py + 2, S - (pW ? 0 : 2) - (pE ? 0 : 2), 2);
        }
        if (!pW) {
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px, py, 2, S);
          ctx.fillStyle = '#47392D';
          ctx.fillRect(px + 2, py + (pN ? 0 : 2), 2, S - (pN ? 0 : 2));
        }
        if (!pE) {
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px + S - 2, py, 2, S);
          ctx.fillStyle = '#382D24';
          ctx.fillRect(px + S - 4, py + (pN ? 0 : 2), 2, S - (pN ? 0 : 2));
        }
        if (!pS) {
          ctx.fillStyle = '#3D3228';
          ctx.fillRect(px, py + S - 6, S, 4);
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px, py + S - 2, S, 2);
        }
      } else if (tile.kind === 'cliff') {
        const pW = isPlateauMass(x - 1, y) || isWall(x - 1, y);
        const pE = isPlateauMass(x + 1, y) || isWall(x + 1, y);
        const sideCliffW =
          getTile(x - 1, y)?.kind === 'cliff' ||
          getTile(x - 1, y)?.kind === 'step' ||
          isWall(x - 1, y);
        const sideCliffE =
          getTile(x + 1, y)?.kind === 'cliff' ||
          getTile(x + 1, y)?.kind === 'step' ||
          isWall(x + 1, y);
        const padL = pW ? 0 : 2;
        const padR = pE ? 0 : 2;
        const cw = S - padL - padR;

        // Dirt shadow under cliff base
        ctx.fillStyle = '#22170F';
        ctx.fillRect(px + padL, py + S - 4, cw, 3);

        // Upper plateau stone lip
        ctx.fillStyle = '#5C4A3A';
        ctx.fillRect(px + padL, py, cw, 7);
        ctx.fillStyle = '#735D4B';
        ctx.fillRect(px + padL, py + 4, cw, 2);
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + padL, py + 6, cw, 2);

        // Layered vertical warm rock ribs
        ctx.fillStyle = '#3D3228';
        ctx.fillRect(px + padL, py + 8, cw, 12);
        ctx.fillStyle = '#2E251D';
        ctx.fillRect(px + padL + 2, py + 11, 7, 8);
        ctx.fillRect(px + padL + 13, py + 10, 8, 9);
        ctx.fillRect(px + padL + 23, py + 12, Math.max(2, cw - 24), 7);
        ctx.fillStyle = '#241C15';
        ctx.fillRect(px + padL, py + 20, cw, 7);
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + padL, py + 27, cw, 2);

        if (!sideCliffW) {
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px, py + (pW ? 7 : 0), 2, pW ? 22 : 28);
        }
        if (!sideCliffE) {
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px + S - 2, py + (pE ? 7 : 0), 2, pE ? 22 : 28);
        }
      } else if (tile.kind === 'step') {
        // Wooden & stone mine stair treads bridging plateau and cavern earth
        ctx.fillStyle = '#524234';
        ctx.fillRect(px, py, S, 6);
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + 2, py + 2, S - 4, S - 4);
        ctx.fillStyle = '#3D3228';
        ctx.fillRect(px + 3, py + 3, S - 6, S - 6);
        // Wooden side rails
        ctx.fillStyle = '#6B4226';
        ctx.fillRect(px + 3, py + 3, 3, S - 5);
        ctx.fillRect(px + S - 6, py + 3, 3, S - 5);
        // 4 timber plank treads
        for (let row = 0; row < 4; row++) {
          const sy = py + 4 + row * 6;
          ctx.fillStyle = '#8B5E3C';
          ctx.fillRect(px + 6, sy, S - 12, 4);
          ctx.fillStyle = '#4A2D18';
          ctx.fillRect(px + 6, sy + 4, S - 12, 2);
        }
        ctx.fillStyle = '#22170F';
        ctx.fillRect(px + 3, py + S - 2, S - 6, 2);
      } else if (tile.kind === 'entrance') {
        const isOuterMouth = y === floor.height - 1;
        const eW = getTile(x - 1, y)?.kind === 'entrance';
        const eE = getTile(x + 1, y)?.kind === 'entrance';

        if (!isOuterMouth) {
          // Timber-planked mine entrance vestibule lit by warm overhead lantern
          ctx.fillStyle = '#4A3423';
          ctx.fillRect(px, py, S, S);
          // Horizontal timber floor planks
          for (let pyRow = 2; pyRow < S; pyRow += 7) {
            ctx.fillStyle = '#6B4226';
            ctx.fillRect(px + 2, py + pyRow, S - 4, 5);
            ctx.fillStyle = '#8B5E3C';
            ctx.fillRect(px + 2, py + pyRow, S - 4, 1);
            ctx.fillStyle = '#2C1E14';
            ctx.fillRect(px + 2, py + pyRow + 5, S - 4, 1);
          }
          if (!eW) {
            ctx.fillStyle = '#6B4226';
            ctx.fillRect(px, py, 5, S);
            ctx.fillStyle = '#8B5E3C';
            ctx.fillRect(px + 1, py, 2, S);
            ctx.fillStyle = '#1A120B';
            ctx.fillRect(px + 4, py, 1, S);
          }
          if (!eE) {
            ctx.fillStyle = '#6B4226';
            ctx.fillRect(px + S - 5, py, 5, S);
            ctx.fillStyle = '#8B5E3C';
            ctx.fillRect(px + S - 4, py, 2, S);
            ctx.fillStyle = '#1A120B';
            ctx.fillRect(px + S - 5, py, 1, S);
          }
        } else {
          // Warm lantern-lit Stardew Mine mouth threshold
          ctx.fillStyle = '#6B4226';
          ctx.fillRect(px, py, S, 18);
          ctx.fillStyle = '#8B5E3C';
          ctx.fillRect(px + 2, py + 2, S - 4, 4);
          ctx.fillRect(px + 2, py + 10, S - 4, 4);
          // Glowing warm threshold steps
          ctx.fillStyle = '#C47A3A';
          ctx.fillRect(px, py + 18, S, 6);
          ctx.fillStyle = '#E8A838';
          ctx.fillRect(px + (eW ? 0 : 3), py + 24, S - (eW ? 0 : 3) - (eE ? 0 : 3), 5);
          ctx.fillStyle = '#F4C15D';
          ctx.fillRect(px + (eW ? 0 : 4), py + 25, S - (eW ? 0 : 4) - (eE ? 0 : 4), 2);
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px, py + 30, S, 2);

          // Timber archway posts & lantern brackets on sides
          if (!eW) {
            ctx.fillStyle = '#6B4226';
            ctx.fillRect(px, py, 6, 29);
            ctx.fillStyle = '#8B5E3C';
            ctx.fillRect(px + 1, py, 2, 29);
            ctx.fillStyle = '#1A120B';
            ctx.fillRect(px + 5, py, 1, 29);
            // Hanging cave mouth lantern
            ctx.fillStyle = '#E8A838';
            ctx.fillRect(px + 6, py + 5, 4, 5);
            ctx.fillStyle = '#F4C15D';
            ctx.fillRect(px + 7, py + 6, 2, 3);
            lanterns.push({ x: px + 8, y: py + 7 });
          }
          if (!eE) {
            ctx.fillStyle = '#6B4226';
            ctx.fillRect(px + S - 6, py, 6, 29);
            ctx.fillStyle = '#8B5E3C';
            ctx.fillRect(px + S - 5, py, 2, 29);
            ctx.fillStyle = '#1A120B';
            ctx.fillRect(px + S - 6, py, 1, 29);
            // Hanging cave mouth lantern
            ctx.fillStyle = '#E8A838';
            ctx.fillRect(px + S - 10, py + 5, 4, 5);
            ctx.fillStyle = '#F4C15D';
            ctx.fillRect(px + S - 9, py + 6, 2, 3);
            lanterns.push({ x: px + S - 8, y: py + 7 });
          }
        }
      } else if (tile.kind === 'entryStairs') {
        // Wooden-framed mine arrival ladder landing (Floor 2+)
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + 3, py + 3, S - 6, S - 6);
        ctx.fillStyle = '#5C4A3A';
        ctx.fillRect(px + 4, py + 4, S - 8, 5);
        // Timber ladder rails
        ctx.fillStyle = '#6B4226';
        ctx.fillRect(px + 6, py + 5, 3, S - 10);
        ctx.fillRect(px + S - 9, py + 5, 3, S - 10);
        for (let row = 0; row < 4; row++) {
          const sy = py + 10 + row * 5;
          ctx.fillStyle = '#8B5E3C';
          ctx.fillRect(px + 9, sy, S - 18, 3);
          ctx.fillStyle = '#4A2D18';
          ctx.fillRect(px + 9, sy + 3, S - 18, 1);
        }
        // Warm brass lantern on post
        ctx.fillStyle = '#E8A838';
        ctx.fillRect(px + 5, py + 4, 4, 4);
        ctx.fillStyle = '#F4C15D';
        ctx.fillRect(px + 6, py + 5, 2, 2);
        lanterns.push({ x: px + 7, y: py + 6 });
      } else if (tile.kind === 'water') {
        const wN = getTile(x, y - 1)?.kind === 'water';
        const wS = getTile(x, y + 1)?.kind === 'water';
        const wW = getTile(x - 1, y)?.kind === 'water';
        const wE = getTile(x + 1, y)?.kind === 'water';

        const l = wW ? 0 : 4;
        const r = wE ? S : S - 4;
        const t = wN ? 0 : 4;
        const b = wS ? S : S - 4;

        // Muddy earthen bank
        ctx.fillStyle = '#2C1E14';
        ctx.fillRect(
          px + Math.max(0, l - 2),
          py + Math.max(0, t - 2),
          r - l + (wW ? 0 : 2) + (wE ? 0 : 2),
          b - t + (wN ? 0 : 2) + (wS ? 0 : 2)
        );
        // Dark subterranean mineral rim
        ctx.fillStyle = '#1E2D30';
        ctx.fillRect(px + l, py + t, r - l, b - t);
        // Muted underground pool (warmed mineral slate-teal, zero electric blue)
        ctx.fillStyle = '#2F464B';
        ctx.fillRect(
          px + l + (wW ? 0 : 2),
          py + t + (wN ? 0 : 2),
          r - l - (wW ? 0 : 2) - (wE ? 0 : 2),
          b - t - (wN ? 0 : 2) - (wS ? 0 : 2)
        );
        // Subtle warm lantern shimmer ripples
        ctx.fillStyle = '#516E73';
        ctx.fillRect(px + 9, py + 10, 6, 2);
        ctx.fillRect(px + 16, py + 18, 5, 2);
        ctx.fillStyle = '#8AA096';
        ctx.fillRect(px + 10, py + 10, 2, 1);
      }
    }
  }

  // Pass 3: Stardew Mines Cave Rock Walls (#3D3228 / #5C4A3A) + Wooden Support Beams & Wall Lanterns
  for (let y = 0; y < floor.height; y++) {
    for (let x = 0; x < floor.width; x++) {
      if (tiles[y][x].kind !== 'wall') continue;

      const px = x * S;
      const py = y * S;

      const nOpen = isOpen(x, y - 1);
      const sOpen = isOpen(x, y + 1);
      const wOpen = isOpen(x - 1, y);
      const eOpen = isOpen(x + 1, y);

      const nVoid = isVoid(x, y - 1);
      const sVoid = isVoid(x, y + 1);
      const wVoid = isVoid(x - 1, y);
      const eVoid = isVoid(x + 1, y);

      const cutNW = nVoid && wVoid ? 5 : 0;
      const cutNE = nVoid && eVoid ? 5 : 0;
      const cutSW = sVoid && wVoid ? 5 : 0;
      const cutSE = sVoid && eVoid ? 5 : 0;

      const fillWallMask = (color: string, yStart: number, yEnd: number, inset = 0) => {
        ctx.fillStyle = color;
        for (let row = yStart; row < yEnd; row++) {
          let x0 = inset;
          let x1 = S - inset;
          if (row < cutNW) x0 = Math.max(x0, cutNW - row + inset);
          if (row < cutNE) x1 = Math.min(x1, S - (cutNE - row + inset));
          if (row >= S - cutSW) x0 = Math.max(x0, row - (S - cutSW) + 1 + inset);
          if (row >= S - cutSE) x1 = Math.min(x1, S - (row - (S - cutSE) + 1 + inset));
          if (x1 > x0) {
            ctx.fillRect(px + x0, py + row, x1 - x0, 1);
          }
        }
      };

      // Outer dark pixel outline (#1A120B)
      fillWallMask('#1A120B', 0, S, 0);

      const padN = nVoid || nOpen ? 2 : 0;
      const padS = sVoid || sOpen ? 2 : 0;
      const padW = wVoid || wOpen ? 2 : 0;
      const padE = eVoid || eOpen ? 2 : 0;

      // Upper wall cap (#5C4A3A warm brown-stone)
      ctx.fillStyle = '#5C4A3A';
      for (let row = padN; row < S - padS; row++) {
        let x0 = padW;
        let x1 = S - padE;
        if (row < cutNW + 2 && cutNW > 0) x0 = Math.max(x0, cutNW + 2 - row);
        if (row < cutNE + 2 && cutNE > 0) x1 = Math.min(x1, S - (cutNE + 2 - row));
        if (row >= S - cutSW - 2 && cutSW > 0) x0 = Math.max(x0, row - (S - cutSW - 2) + 1);
        if (row >= S - cutSE - 2 && cutSE > 0) x1 = Math.min(x1, S - (row - (S - cutSE - 2) + 1));
        if (x1 > x0) {
          ctx.fillRect(px + x0, py + row, x1 - x0, 1);
        }
      }

      // Deterministic rock texture blocks (#705A47 / #3D3228)
      const hA = hash2(x, y, 211);
      const hB = hash2(x, y, 223);
      ctx.fillStyle = '#705A47';
      ctx.fillRect(px + 4 + Math.floor(hA * 8), py + 4 + Math.floor(hB * 6), 10, 5);
      ctx.fillStyle = '#3D3228';
      ctx.fillRect(px + 14 - Math.floor(hB * 6), py + 9 + Math.floor(hA * 6), 9, 5);

      // Occasional embedded copper ore glints in wall rock
      if (hash2(x, y, 241) < 0.14) {
        ctx.fillStyle = '#C47A3A';
        ctx.fillRect(px + 8 + Math.floor(hA * 12), py + 6 + Math.floor(hB * 4), 4, 3);
      }

      // Vertical southern cliff face + Wooden Stardew Mine Support Beams!
      if (sOpen) {
        ctx.fillStyle = '#22170F';
        ctx.fillRect(px + padW, py + S - 2, S - padW - padE, 2);

        // Chiseled upper lip
        ctx.fillStyle = '#7A634E';
        ctx.fillRect(px + padW, py + 11, S - padW - padE, 2);
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + padW, py + 13, S - padW - padE, 2);

        // Tall layered rock strata cliff face (#3D3228 / #2C1E14)
        ctx.fillStyle = '#3D3228';
        ctx.fillRect(px + padW, py + 15, S - padW - padE, 10);
        ctx.fillStyle = '#2E241C';
        ctx.fillRect(px + padW + 2, py + 16, 7, 8);
        ctx.fillRect(px + padW + 13, py + 17, 8, 7);
        ctx.fillRect(px + padW + 23, py + 15, Math.max(2, S - padW - padE - 24), 9);
        ctx.fillStyle = '#241A13';
        ctx.fillRect(px + padW, py + 24, S - padW - padE, 5);
        ctx.fillStyle = '#1A120B';
        ctx.fillRect(px + padW, py + 28, S - padW - padE, 2);

        // Wooden mine horizontal top crossbeam along southern wall cliffs
        ctx.fillStyle = '#6B4226';
        ctx.fillRect(px + padW, py + 13, S - padW - padE, 4);
        ctx.fillStyle = '#8B5E3C';
        ctx.fillRect(px + padW, py + 13, S - padW - padE, 1);
        ctx.fillStyle = '#3B2212';
        ctx.fillRect(px + padW, py + 16, S - padW - padE, 1);

        // Periodic sturdy vertical timber posts & hanging mine lanterns
        if ((x + y) % 3 === 0) {
          // Left wooden beam post
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px + 3, py + 13, 6, 17);
          ctx.fillStyle = '#6B4226';
          ctx.fillRect(px + 4, py + 13, 4, 16);
          ctx.fillStyle = '#8B5E3C';
          ctx.fillRect(px + 4, py + 14, 2, 14);
          // Copper bracket nail
          ctx.fillStyle = '#C47A3A';
          ctx.fillRect(px + 5, py + 15, 2, 2);
          // Diagonal timber strut
          ctx.fillStyle = '#6B4226';
          ctx.fillRect(px + 8, py + 17, 3, 2);
          ctx.fillRect(px + 8, py + 19, 2, 2);
        }

        if ((x * 5 + y * 3) % 7 === 0) {
          // Wall-mounted iron bracket & glowing warm mine lantern!
          ctx.fillStyle = '#3D3228';
          ctx.fillRect(px + 14, py + 15, 4, 2);
          ctx.fillStyle = '#1A120B';
          ctx.fillRect(px + 13, py + 17, 6, 7);
          ctx.fillStyle = '#C47A3A';
          ctx.fillRect(px + 14, py + 17, 4, 2);
          ctx.fillStyle = '#E8A838';
          ctx.fillRect(px + 14, py + 19, 4, 4);
          ctx.fillStyle = '#F4C15D';
          ctx.fillRect(px + 15, py + 20, 2, 2);
          ctx.fillStyle = '#6B4226';
          ctx.fillRect(px + 14, py + 23, 4, 1);
          lanterns.push({ x: px + 16, y: py + 21 });
        }
      } else if (nOpen) {
        ctx.fillStyle = '#735D4B';
        ctx.fillRect(px + padW, py + 2, S - padW - padE, 4);
        ctx.fillStyle = '#3D3228';
        ctx.fillRect(px + padW, py + S - 8, S - padW - padE, 6);
        // Subtle timber cap rail along southern cave rim
        if (x % 4 === 0) {
          ctx.fillStyle = '#6B4226';
          ctx.fillRect(px + 12, py + 2, 8, 6);
          ctx.fillStyle = '#8B5E3C';
          ctx.fillRect(px + 13, py + 3, 6, 2);
        }
      }

      if (eOpen && !sOpen) {
        ctx.fillStyle = '#735D4B';
        ctx.fillRect(px + S - 5, py + padN, 3, S - padN - padS);
      }
      if (wOpen && !sOpen) {
        ctx.fillStyle = '#3D3228';
        ctx.fillRect(px + 2, py + padN, 3, S - padN - padS);
      }
    }
  }

  return { canvas, lanterns };
}

function buildSpriteAtlas(): SpriteAtlas {
  const S = CONFIG.TILE_SIZE;
  const stones: HTMLCanvasElement[] = [];

  // Variant 0: Warm rounded cave boulder with copper Tumblestone flecks
  {
    const [stone0, s0] = makeOffscreen(S, S);
    s0.fillStyle = 'rgba(26, 18, 11, 0.55)';
    s0.fillRect(5, 24, 22, 5);
    s0.fillStyle = '#1A120B';
    s0.fillRect(7, 5, 18, 20);
    s0.fillRect(5, 8, 22, 15);
    s0.fillRect(4, 11, 24, 10);
    s0.fillStyle = '#5C4A3A';
    s0.fillRect(8, 6, 16, 17);
    s0.fillRect(6, 9, 20, 13);
    s0.fillRect(5, 12, 22, 8);
    s0.fillStyle = '#7C6551';
    s0.fillRect(8, 7, 13, 4);
    s0.fillRect(6, 10, 6, 6);
    s0.fillStyle = '#997E66';
    s0.fillRect(9, 8, 7, 2);
    s0.fillStyle = '#3D3228';
    s0.fillRect(14, 17, 11, 5);
    s0.fillRect(19, 12, 7, 8);
    // Tiny copper/Tumblestone mineral glint
    s0.fillStyle = '#C47A3A';
    s0.fillRect(16, 11, 3, 2);
    stones.push(stone0);
  }

  // Variant 1: Faceted angular mine rock cluster
  {
    const [stone1, s1] = makeOffscreen(S, S);
    s1.fillStyle = 'rgba(26, 18, 11, 0.55)';
    s1.fillRect(4, 23, 24, 6);
    s1.fillStyle = '#1A120B';
    s1.fillRect(8, 4, 14, 19);
    s1.fillRect(4, 12, 24, 13);
    s1.fillStyle = '#524234';
    s1.fillRect(9, 5, 12, 16);
    s1.fillRect(5, 13, 22, 10);
    s1.fillStyle = '#745F4C';
    s1.fillRect(10, 6, 8, 5);
    s1.fillRect(6, 14, 7, 4);
    s1.fillStyle = '#927962';
    s1.fillRect(11, 7, 5, 2);
    s1.fillStyle = '#3D3228';
    s1.fillRect(16, 14, 10, 8);
    s1.fillStyle = '#8B5E3C';
    s1.fillRect(8, 17, 3, 2);
    stones.push(stone1);
  }

  // Variant 2: Tall craggy copper-veined hard rock
  {
    const [stone2, s2] = makeOffscreen(S, S);
    s2.fillStyle = 'rgba(26, 18, 11, 0.55)';
    s2.fillRect(6, 24, 20, 5);
    s2.fillStyle = '#1A120B';
    s2.fillRect(9, 3, 14, 22);
    s2.fillRect(6, 9, 20, 15);
    s2.fillStyle = '#4B3C30';
    s2.fillRect(10, 4, 12, 19);
    s2.fillRect(7, 10, 18, 12);
    s2.fillStyle = '#6B5644';
    s2.fillRect(11, 5, 7, 7);
    s2.fillRect(8, 11, 5, 5);
    s2.fillStyle = '#8A715B';
    s2.fillRect(11, 6, 4, 3);
    s2.fillStyle = '#332820';
    s2.fillRect(16, 13, 8, 9);
    // Warm copper ore seam
    s2.fillStyle = '#C47A3A';
    s2.fillRect(12, 15, 4, 3);
    s2.fillStyle = '#E8A838';
    s2.fillRect(13, 15, 2, 1);
    stones.push(stone2);
  }

  // 3 Crack stage overlays
  const cracks: HTMLCanvasElement[] = [];
  for (let stage = 1; stage <= 3; stage++) {
    const [cc, cCtx] = makeOffscreen(S, S);
    cCtx.fillStyle = '#1A120B';
    cCtx.fillRect(14, 8, 2, 4);
    cCtx.fillRect(15, 12, 2, 3);
    cCtx.fillRect(13, 15, 2, 2);
    if (stage >= 2) {
      cCtx.fillRect(16, 13, 4, 2);
      cCtx.fillRect(19, 15, 2, 4);
      cCtx.fillRect(10, 14, 3, 2);
      cCtx.fillRect(9, 16, 2, 3);
    }
    if (stage >= 3) {
      cCtx.fillRect(12, 17, 2, 5);
      cCtx.fillRect(18, 9, 2, 4);
      cCtx.fillRect(8, 11, 4, 2);
      cCtx.fillStyle = '#E8A838';
      cCtx.fillRect(15, 13, 1, 2);
    }
    cracks.push(cc);
  }

  // Stardew-style wooden mine ladder descending into dark shaft
  const [stairs, stCtx] = makeOffscreen(S, S);
  stCtx.fillStyle = '#1A120B';
  stCtx.fillRect(4, 3, 24, 26);
  stCtx.fillStyle = '#2C1E14';
  stCtx.fillRect(6, 5, 20, 22);
  // Dark shaft hole
  stCtx.fillStyle = '#120C07';
  stCtx.fillRect(8, 7, 16, 19);
  // Wooden ladder rails (#6B4226 / #8B5E3C)
  stCtx.fillStyle = '#6B4226';
  stCtx.fillRect(7, 4, 3, 24);
  stCtx.fillRect(22, 4, 3, 24);
  stCtx.fillStyle = '#8B5E3C';
  stCtx.fillRect(8, 4, 1, 24);
  stCtx.fillRect(23, 4, 1, 24);
  // Wooden rungs
  for (let ry = 8; ry <= 23; ry += 5) {
    stCtx.fillStyle = '#8B5E3C';
    stCtx.fillRect(10, ry, 12, 2);
    stCtx.fillStyle = '#4A2D18';
    stCtx.fillRect(10, ry + 2, 12, 1);
  }
  // Warm brass ladder post lantern
  stCtx.fillStyle = '#E8A838';
  stCtx.fillRect(5, 3, 4, 4);
  stCtx.fillStyle = '#F4C15D';
  stCtx.fillRect(6, 4, 2, 2);

  return { stones, cracks, stairs };
}

function drawPlayerSprite(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  color: string,
  isActive: boolean,
  hasFuel: boolean,
  bobOffset: number,
  label: string
): void {
  const x = Math.round(px);
  const y = Math.round(py + bobOffset);

  // Warm cavern ground shadow
  ctx.fillStyle = 'rgba(18, 12, 7, 0.65)';
  ctx.fillRect(x + 8, Math.round(py) + 25, 16, 4);

  // Sturdy leather miner boots
  ctx.fillStyle = '#1A120B';
  ctx.fillRect(x + 10, y + 23, 4, 4);
  ctx.fillRect(x + 18, y + 23, 4, 4);
  ctx.fillStyle = '#6B4226';
  ctx.fillRect(x + 11, y + 23, 2, 2);
  ctx.fillRect(x + 19, y + 23, 2, 2);

  // Rustic miner overalls & tunic
  ctx.fillStyle = '#2C1E14';
  ctx.fillRect(x + 9, y + 14, 14, 10);
  ctx.fillStyle = '#6B4226';
  ctx.fillRect(x + 10, y + 15, 12, 8);
  // Explorer neckerchief / vest accent in player color
  ctx.fillStyle = color;
  ctx.fillRect(x + 10, y + 15, 12, 3);
  // Copper belt buckle
  ctx.fillStyle = '#C47A3A';
  ctx.fillRect(x + 15, y + 20, 2, 2);

  // Face
  ctx.fillStyle = '#E6BD94';
  ctx.fillRect(x + 10, y + 7, 12, 8);
  // Eyes
  ctx.fillStyle = '#1A120B';
  ctx.fillRect(x + 12, y + 10, 2, 2);
  ctx.fillRect(x + 18, y + 10, 2, 2);

  // Explorer/Miner brimmed hat with pixel outline
  ctx.fillStyle = '#1A120B';
  ctx.fillRect(x + 8, y + 3, 16, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x + 9, y + 3, 14, 4);
  ctx.fillRect(x + 7, y + 7, 18, 2);
  // Brass headlamp gem
  ctx.fillStyle = hasFuel ? '#F4C15D' : '#5C4A3A';
  ctx.fillRect(x + 14, y + 4, 4, 2);

  // Hand-held brass mine lantern
  if (hasFuel) {
    ctx.fillStyle = '#6B4226';
    ctx.fillRect(x + 23, y + 16, 4, 6);
    ctx.fillStyle = '#E8A838';
    ctx.fillRect(x + 24, y + 17, 2, 4);
    ctx.fillStyle = '#F4C15D';
    ctx.fillRect(x + 24, y + 18, 2, 2);
  }

  // Active player turn arrow indicator
  if (isActive) {
    ctx.fillStyle = '#F4C15D';
    ctx.fillRect(x + 14, y - 3, 4, 2);
    ctx.fillRect(x + 15, y - 1, 2, 2);
  }

  // Pixel nameplate tag
  ctx.font = 'bold 9px "Pixelify Sans", monospace';
  ctx.textAlign = 'center';
  const nameShort = label.length > 9 ? label.slice(0, 8) + '…' : label;
  ctx.fillStyle = 'rgba(26, 18, 11, 0.9)';
  const tw = ctx.measureText(nameShort).width + 6;
  ctx.fillRect(x + 16 - tw / 2, Math.round(py) - 12, tw, 10);
  ctx.fillStyle = isActive ? '#F4C15D' : '#F5E6C8';
  ctx.fillText(nameShort, x + 16, Math.round(py) - 4);
}

export const MiningCanvas: React.FC<MiningCanvasProps> = ({
  mode,
  state,
  floor,
  viewerId,
  viewerRole,
  gmShowHp,
  selectedTool,
  pingMode = false,
  canControlTurn,
  lastFeedback,
  onTileClick,
  onTilePing,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<SpriteAtlas | null>(null);
  const terrainCacheRef = useRef<{
    floor: GeneratedFloor | null;
    canvas: HTMLCanvasElement | null;
    lanterns: WallLanternSpot[];
  }>({
    floor: null,
    canvas: null,
    lanterns: [],
  });
  const hoverTileRef = useRef<{ x: number; y: number } | null>(null);
  const [canvasCssSize, setCanvasCssSize] = useState<{ w: number; h: number }>({
    w: CONFIG.GRID_COLS * CONFIG.TILE_SIZE,
    h: CONFIG.GRID_ROWS * CONFIG.TILE_SIZE,
  });

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const logicalW = CONFIG.GRID_COLS * CONFIG.TILE_SIZE;
      const logicalH = CONFIG.GRID_ROWS * CONFIG.TILE_SIZE;
      const scale = Math.min(el.clientWidth / logicalW, el.clientHeight / logicalH);
      if (scale > 0) {
        setCanvasCssSize({
          w: Math.max(320, Math.floor(logicalW * scale)),
          h: Math.max(224, Math.floor(logicalH * scale)),
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const propsRef = useRef({
    mode,
    state,
    floor,
    viewerId,
    viewerRole,
    gmShowHp,
    selectedTool,
    pingMode,
    canControlTurn,
  });
  propsRef.current = {
    mode,
    state,
    floor,
    viewerId,
    viewerRole,
    gmShowHp,
    selectedTool,
    pingMode,
    canControlTurn,
  };

  // Drifting warm underground dust motes (pre-allocated, zero GC)
  const dustMotesRef = useRef<DustMote[]>(
    Array.from({ length: DUST_MOTE_COUNT }, (_, i) => ({
      x: hash2(i, 3, 7) * CONFIG.GRID_COLS * CONFIG.TILE_SIZE,
      y: hash2(i, 9, 19) * CONFIG.GRID_ROWS * CONFIG.TILE_SIZE,
      vx: (hash2(i, 13, 31) - 0.5) * 6,
      vy: -2.5 - hash2(i, 17, 43) * 4.5,
      size: i % 3 === 0 ? 2 : 1,
      phase: hash2(i, 23, 59) * Math.PI * 2,
      color: i % 4 === 0 ? '#C47A3A' : i % 2 === 0 ? '#E8A838' : '#F4C15D',
    }))
  );

  // Pooled impact particles & callouts (Zero-GC)
  const particlesRef = useRef<Particle[]>(
    Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 2,
      color: '#F5E6C8',
    }))
  );
  const particleCursorRef = useRef(0);

  const calloutsRef = useRef<FloatingCallout[]>(
    Array.from({ length: CALLOUT_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      text: '',
      color: '#F5E6C8',
      life: 0,
      maxLife: 1,
    }))
  );
  const calloutCursorRef = useRef(0);

  const shardRingRef = useRef<ShardGlowRing>({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 0.75,
  });
  const shakeRef = useRef(0);
  const lastProcessedFeedbackRef = useRef<ActionFeedback | null>(null);

  // Spawn visual FX when feedback arrives
  useEffect(() => {
    if (!lastFeedback || lastFeedback === lastProcessedFeedbackRef.current) return;
    lastProcessedFeedbackRef.current = lastFeedback;
    if (lastFeedback.tileX === undefined || lastFeedback.tileY === undefined) return;

    const cx = lastFeedback.tileX * CONFIG.TILE_SIZE + 16;
    const cy = lastFeedback.tileY * CONFIG.TILE_SIZE + 16;
    const pool = particlesRef.current;

    const spawnParticle = (color: string, speed: number, size: number, life: number) => {
      const p = pool[particleCursorRef.current];
      particleCursorRef.current = (particleCursorRef.current + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.8) * speed;
      p.active = true;
      p.x = cx + (Math.random() - 0.5) * 10;
      p.y = cy + (Math.random() - 0.5) * 10;
      p.vx = Math.cos(angle) * mag;
      p.vy = Math.sin(angle) * mag - 25;
      p.life = life;
      p.maxLife = life;
      p.size = size;
      p.color = color;
    };

    const spawnCallout = (text: string, color: string) => {
      const c = calloutsRef.current[calloutCursorRef.current];
      calloutCursorRef.current = (calloutCursorRef.current + 1) % CALLOUT_POOL_SIZE;
      c.active = true;
      c.x = cx;
      c.y = cy - 8;
      c.text = text;
      c.color = color;
      c.life = 0.95;
      c.maxLife = 0.95;
    };

    if (lastFeedback.type === 'crack') {
      shakeRef.current = lastFeedback.nat === 1 ? 0.55 : 0.28;
      for (let i = 0; i < 8; i++) spawnParticle(i % 2 === 0 ? '#5C4A3A' : '#8B5E3C', 65, 3, 0.42);
      spawnCallout(lastFeedback.nat === 1 ? 'NAT 1!' : 'Retak!', lastFeedback.nat === 1 ? '#C45945' : '#E8A838');
    } else if (lastFeedback.type === 'break') {
      shakeRef.current = 0.45;
      for (let i = 0; i < 18; i++) {
        spawnParticle(i % 2 === 0 ? '#7C6551' : '#3D3228', 95, 3, 0.55);
      }
      spawnCallout(lastFeedback.nat === 20 ? 'NAT 20!' : 'PECAH!', '#F4C15D');
    } else if (lastFeedback.type === 'shard') {
      shakeRef.current = 0.65;
      shardRingRef.current = { active: true, x: cx, y: cy, life: 0.75, maxLife: 0.75 };
      const shardColors = ['#E8A838', '#F4C15D', '#C47A3A', '#7DA8B0', '#8FB066'];
      for (let i = 0; i < 28; i++) {
        spawnParticle(shardColors[i % shardColors.length], 115, 3, 0.75);
      }
      spawnCallout('SHARD!', '#F4C15D');
    } else if (lastFeedback.type === 'investigate') {
      for (let i = 0; i < 6; i++) spawnParticle('#F4C15D', 40, 2, 0.45);
      spawnCallout('Cek', '#F4C15D');
    }
  }, [lastFeedback]);

  // Mount isolated 60fps canvas animation loop once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!atlasRef.current) {
      atlasRef.current = buildSpriteAtlas();
    }

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const {
        mode: curMode,
        state: curState,
        floor: curFloor,
        viewerId: curViewerId,
        viewerRole: curViewerRole,
        gmShowHp: curGmShowHp,
        selectedTool: curTool,
        pingMode: curPingMode,
        canControlTurn: curCanControl,
      } = propsRef.current;

      const atlas = atlasRef.current!;
      const S = CONFIG.TILE_SIZE;
      const W = curFloor.width * S;
      const H = curFloor.height * S;

      ctx.imageSmoothingEnabled = false;
      ctx.save();

      if (shakeRef.current > 0) {
        shakeRef.current = Math.max(0, shakeRef.current - dt * 2.5);
        const mag = shakeRef.current * shakeRef.current * 8;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      let terrainCanvas = terrainCacheRef.current.canvas;
      let wallLanterns = terrainCacheRef.current.lanterns;
      if (terrainCacheRef.current.floor !== curFloor || !terrainCanvas) {
        const built = buildTerrainCanvas(curFloor);
        terrainCanvas = built.canvas;
        wallLanterns = built.lanterns;
        terrainCacheRef.current = {
          floor: curFloor,
          canvas: terrainCanvas,
          lanterns: wallLanterns,
        };
      }

      ctx.fillStyle = '#1A120B';
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(terrainCanvas, 0, 0);

      const viewerPlayer = curState.players[curViewerId];
      const activePlayer = curState.activePlayerId
        ? curState.players[curState.activePlayerId]
        : null;

      // Compute warm lantern lighting per tile
      const isLitTile = (tx: number, ty: number): number => {
        if (curMode === 'title') {
          const driftX = 9.5 + Math.sin(now * 0.0004) * 3.5;
          const driftY = 6.5 + Math.cos(now * 0.0003) * 2.0;
          const d = Math.hypot(tx - driftX, ty - driftY);
          const r = 6.2 + Math.sin(now * 0.004) * 0.15;
          if (d <= r) return Math.max(0.22, 1 - d / (r + 1.2));
          return 0.18;
        }

        if (curViewerRole === 'GM') {
          let best = 0.5;
          for (const id of curState.turnOrder) {
            const p = curState.players[id];
            if (!p || p.fuel <= 0) continue;
            const r = getLightRadius(p, curState.floorNumber, curState.settings);
            const d = Math.hypot(tx - p.x, ty - p.y);
            if (d <= r + 0.15) {
              best = Math.max(best, 1 - (d / (r + 1.5)) * 0.42);
            }
          }
          return best;
        }

        const subject = viewerPlayer ?? activePlayer;
        if (!subject || subject.fuel <= 0) return 0;
        const radius = getLightRadius(subject, curState.floorNumber, curState.settings);
        const d = Math.hypot(tx - subject.x, ty - subject.y);
        if (d <= radius + 0.15) {
          return Math.max(0.26, 1 - (d / (radius + 1.4)) * 0.52);
        }
        return 0;
      };

      // Draw dynamic stones, wooden mine ladders, cracks, badges, and warm cave darkness mask
      for (let y = 0; y < curFloor.height; y++) {
        for (let x = 0; x < curFloor.width; x++) {
          const tile = curFloor.tiles[y][x];
          if (tile.kind === 'void') continue;

          const light = isLitTile(x, y);
          const px = x * S;
          const py = y * S;

          if (light <= 0) {
            ctx.fillStyle = '#1A120B';
            ctx.fillRect(px, py, S, S);
            continue;
          }

          if (tile.kind === 'stone' && tile.stone) {
            const broken = isStoneBroken(curState, x, y);
            if (broken) {
              if (tile.stone.hasStairs && curState.stairsRevealed) {
                ctx.drawImage(atlas.stairs, px, py);
                const pulse = 0.16 + 0.12 * Math.sin(now * 0.005);
                ctx.fillStyle = `rgba(232, 168, 56, ${pulse})`;
                ctx.fillRect(px + 2, py + 2, S - 4, S - 4);
                if (curState.stairsApproved) {
                  ctx.strokeStyle = '#7B9A52';
                  ctx.lineWidth = 2;
                  ctx.strokeRect(px + 1, py + 1, S - 2, S - 2);
                  ctx.fillStyle = '#F4C15D';
                  ctx.fillRect(px + 14, py + 24, 4, 3);
                  ctx.fillRect(px + 12, py + 22, 8, 2);
                }
              }
            } else {
              const stoneSprite = atlas.stones[tile.stone.variant % atlas.stones.length];
              ctx.drawImage(stoneSprite, px, py);

              // Warm Pokémon Tera/Apricorn mineral crystals on Rich Vein stones
              if (tile.stone.isRichVein) {
                const glint = 0.65 + 0.35 * Math.sin(now * 0.006 + x * 1.7 + y * 2.3);
                ctx.fillStyle = `rgba(232, 168, 56, ${glint.toFixed(2)})`;
                ctx.fillRect(px + 10, py + 10, 4, 5);
                ctx.fillRect(px + 18, py + 14, 4, 4);
                ctx.fillStyle = '#C47A3A';
                ctx.fillRect(px + 10, py + 14, 4, 2);
                ctx.fillRect(px + 18, py + 17, 4, 2);
                ctx.fillStyle = '#F4C15D';
                ctx.fillRect(px + 11, py + 11, 2, 2);
                ctx.fillRect(px + 19, py + 15, 2, 2);
                ctx.fillStyle = '#F5E6C8';
                ctx.fillRect(px + 15, py + 8, 2, 2);
              }

              const key = tileKey(x, y);
              const dmg = curState.floorChanges.damaged[key] ?? 0;
              if (dmg > 0) {
                const stageIdx = dmg >= 8 ? 2 : dmg >= 4 ? 1 : 0;
                ctx.drawImage(atlas.cracks[stageIdx], px, py);
              }

              // Investigation label badges (never reveal HP or item type)
              const inv = curState.floorChanges.investigated[key];
              if (inv) {
                if (inv.status === 'berisi') {
                  ctx.fillStyle = inv.isRichVein ? '#F4C15D' : '#C47A3A';
                  ctx.fillRect(px + 6, py + 20, 4, 4);
                  ctx.fillStyle = '#1A120B';
                  ctx.fillRect(px + 3, py + 3, 13, 10);
                  ctx.fillStyle = inv.isRichVein ? '#F4C15D' : '#F5E6C8';
                  ctx.font = 'bold 8px "Silkscreen", monospace';
                  ctx.textAlign = 'left';
                  ctx.fillText(
                    inv.isRichVein ? 'VK' : inv.hardness === 'keras' ? 'BK' : 'BL',
                    px + 4,
                    py + 11
                  );
                } else if (inv.status === 'plain') {
                  ctx.fillStyle = '#1A120B';
                  ctx.fillRect(px + 3, py + 3, 13, 10);
                  ctx.fillStyle = '#CBB796';
                  ctx.font = 'bold 8px "Silkscreen", monospace';
                  ctx.textAlign = 'left';
                  ctx.fillText(inv.hardness === 'keras' ? 'PK' : 'PL', px + 4, py + 11);
                } else {
                  ctx.fillStyle = '#1A120B';
                  ctx.fillRect(px + 3, py + 3, 9, 10);
                  ctx.fillStyle = '#C45945';
                  ctx.font = 'bold 8px "Silkscreen", monospace';
                  ctx.textAlign = 'left';
                  ctx.fillText('?', px + 5, py + 11);
                }

                if (inv.hasBonus) {
                  ctx.fillStyle = '#536E36';
                  ctx.fillRect(px + 3, py + 23, 14, 7);
                  ctx.fillStyle = '#F5E6C8';
                  ctx.font = 'bold 7px "Silkscreen", monospace';
                  ctx.fillText('+2', px + 4, py + 29);
                }

                if (inv.nearStairs && !curState.stairsRevealed) {
                  // Warm amber draft indicator showing stairs are within 2 tiles
                  ctx.fillStyle = '#1A120B';
                  ctx.fillRect(px + 20, py + 20, 9, 9);
                  ctx.fillStyle = '#E8A838';
                  ctx.fillRect(px + 22, py + 22, 5, 1);
                  ctx.fillRect(px + 21, py + 24, 6, 1);
                  ctx.fillRect(px + 23, py + 26, 4, 1);
                }
              }

              // UI-level secrecy: HP number is rendered ONLY when viewerRole === 'GM' and gmShowHp is true.
              if (curViewerRole === 'GM' && curGmShowHp) {
                const currentHp = Math.max(1, tile.stone.maxHp - dmg);
                ctx.fillStyle = 'rgba(26, 18, 11, 0.92)';
                ctx.fillRect(px + 15, py + 2, 15, 10);
                ctx.fillStyle = tile.stone.hasStairs
                  ? '#7B9A52'
                  : tile.stone.isRichVein
                  ? '#F4C15D'
                  : '#E8A838';
                ctx.font = 'bold 8px "Silkscreen", monospace';
                ctx.textAlign = 'right';
                ctx.fillText(String(currentHp), px + 29, py + 10);
              }
            }
          }

          // Warm underground umber darkness falloff
          if (light < 0.99) {
            const darknessAlpha = Math.max(0, Math.min(0.84, 1 - light));
            ctx.fillStyle = `rgba(26, 18, 11, ${darknessAlpha.toFixed(2)})`;
            ctx.fillRect(px, py, S, S);
          }
        }
      }

      // Warm wall lantern ambient pixel halos & subtle diagonal light rays
      for (const l of wallLanterns) {
        const tx = Math.floor(l.x / S);
        const ty = Math.floor(l.y / S);
        if (isLitTile(tx, ty) <= 0) continue;
        const flicker = 0.08 + 0.03 * Math.sin(now * 0.009 + l.x * 0.3);
        ctx.fillStyle = `rgba(232, 168, 56, ${flicker.toFixed(3)})`;
        ctx.fillRect(l.x - 14, l.y - 8, 28, 24);
        ctx.fillStyle = `rgba(244, 193, 93, ${(flicker * 1.15).toFixed(3)})`;
        ctx.fillRect(l.x - 6, l.y - 3, 12, 14);
        // Subtle pixel light ray cone downward onto dirt floor
        ctx.fillStyle = `rgba(244, 193, 93, ${(flicker * 0.65).toFixed(3)})`;
        ctx.fillRect(l.x - 8, l.y + 12, 16, 10);
      }

      // Highlight valid targetable adjacent stones for active player
      if (
        curMode === 'playing' &&
        curCanControl &&
        activePlayer &&
        activePlayer.fuel > 0 &&
        curState.turnActionsLeft > 0 &&
        (curTool === 'investigasi' || curTool === 'tambang')
      ) {
        const dirs = [
          { dx: 1, dy: 0 },
          { dx: -1, dy: 0 },
          { dx: 0, dy: 1 },
          { dx: 0, dy: -1 },
        ];
        const hover = hoverTileRef.current;
        for (const { dx, dy } of dirs) {
          const tx = activePlayer.x + dx;
          const ty = activePlayer.y + dy;
          if (tx < 0 || tx >= curFloor.width || ty < 0 || ty >= curFloor.height) continue;
          const tile = curFloor.tiles[ty][tx];
          if (tile.kind === 'stone' && !isStoneBroken(curState, tx, ty)) {
            const isHovered = hover && hover.x === tx && hover.y === ty;
            const pulse = 0.48 + 0.32 * Math.sin(now * 0.008);
            ctx.strokeStyle =
              curTool === 'investigasi'
                ? `rgba(244, 193, 93, ${isHovered ? 1 : pulse})`
                : `rgba(196, 122, 58, ${isHovered ? 1 : pulse})`;
            ctx.lineWidth = isHovered ? 2.5 : 1.5;
            ctx.strokeRect(tx * S + 2, ty * S + 2, S - 4, S - 4);
          }
        }
      }

      // Draw players in playing mode + warm handheld lantern aura
      if (curMode === 'playing') {
        curState.turnOrder.forEach((pid) => {
          const p = curState.players[pid];
          if (!p) return;
          if (curViewerRole === 'PLAYER' && p.id !== curViewerId) {
            if (isLitTile(p.x, p.y) <= 0) return;
          }
          const isAct = p.id === curState.activePlayerId;
          const bob = isAct ? Math.sin(now * 0.006) * 1.2 : 0;
          const sameTilePeers = curState.turnOrder.filter((oid) => {
            const op = curState.players[oid];
            return op && op.x === p.x && op.y === p.y;
          });
          const offsetIdx = sameTilePeers.indexOf(p.id);
          const overlapX = sameTilePeers.length > 1 ? (offsetIdx - (sameTilePeers.length - 1) / 2) * 5 : 0;

          if (p.fuel > 0) {
            const lx = p.x * S + 24 + overlapX;
            const ly = p.y * S + 18;
            const glowAlpha = 0.08 + 0.03 * Math.sin(now * 0.007 + p.x);
            ctx.fillStyle = `rgba(232, 168, 56, ${glowAlpha.toFixed(3)})`;
            ctx.fillRect(lx - 18, ly - 18, 36, 36);
          }

          if (isAct) {
            ctx.strokeStyle = 'rgba(244, 193, 93, 0.85)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(p.x * S + 3 + overlapX, p.y * S + 3, S - 6, S - 6);
          }

          drawPlayerSprite(
            ctx,
            p.x * S + overlapX,
            p.y * S,
            p.color,
            isAct,
            p.fuel > 0,
            bob,
            p.name
          );
        });
      }

      // Subtle drifting warm cave dust motes inside lit regions
      const motes = dustMotesRef.current;
      for (let i = 0; i < DUST_MOTE_COUNT; i++) {
        const m = motes[i];
        m.x += (m.vx + Math.sin(now * 0.001 + m.phase) * 2.5) * dt;
        m.y += m.vy * dt;
        if (m.y < 0) m.y += H;
        if (m.x < 0) m.x += W;
        if (m.x >= W) m.x -= W;

        const tx = Math.floor(m.x / S);
        const ty = Math.floor(m.y / S);
        if (isLitTile(tx, ty) > 0.15) {
          const alpha = 0.22 + 0.16 * Math.sin(now * 0.003 + m.phase);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = m.color;
          ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
        }
      }
      ctx.globalAlpha = 1;

      // Shard drop expanding warm pixel ring
      const ring = shardRingRef.current;
      if (ring.active) {
        ring.life -= dt;
        if (ring.life <= 0) {
          ring.active = false;
        } else {
          const progress = 1 - ring.life / ring.maxLife;
          const r = 6 + progress * 38;
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(244, 193, 93, ${(1 - progress) * 0.9})`;
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(ring.x, ring.y, r * 0.65, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(196, 122, 58, ${(1 - progress) * 0.85})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // Update and render pooled impact particles
      const pool = particlesRef.current;
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const pt = pool[i];
        if (!pt.active) continue;
        pt.life -= dt;
        if (pt.life <= 0) {
          pt.active = false;
          continue;
        }
        pt.vy += 180 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // Update and render floating callouts
      const callouts = calloutsRef.current;
      ctx.font = 'bold 9px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
        const c = callouts[i];
        if (!c.active) continue;
        c.life -= dt;
        if (c.life <= 0) {
          c.active = false;
          continue;
        }
        c.y -= 18 * dt;
        ctx.globalAlpha = Math.min(1, (c.life / c.maxLife) * 1.3);
        ctx.fillStyle = '#1A120B';
        ctx.fillText(c.text, Math.round(c.x) + 1, Math.round(c.y) + 1);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, Math.round(c.x), Math.round(c.y));
      }
      ctx.globalAlpha = 1;

      // Ping mode hover crosshair
      if (curMode === 'playing' && curPingMode && hoverTileRef.current) {
        const h = hoverTileRef.current;
        ctx.strokeStyle = 'rgba(244, 193, 93, 0.95)';
        ctx.lineWidth = 2;
        ctx.strokeRect(h.x * S + 3, h.y * S + 3, S - 6, S - 6);
      }

      // Shared active map ping beacon
      if (curMode === 'playing' && curState.activePing) {
        const ping = curState.activePing;
        const ageMs = Date.now() - ping.createdAt;
        if (ageMs >= 0 && ageMs < CONFIG.PING_DURATION_MS) {
          const pcx = ping.x * S + S / 2;
          const pcy = ping.y * S + S / 2;
          const cycle = (ageMs % 1000) / 1000;
          const fade = Math.max(0.25, 1 - ageMs / CONFIG.PING_DURATION_MS);

          ctx.save();
          ctx.globalAlpha = fade;
          ctx.strokeStyle = ping.playerColor || '#F4C15D';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(
            pcx - (6 + cycle * 16),
            pcy - (6 + cycle * 16),
            (6 + cycle * 16) * 2,
            (6 + cycle * 16) * 2
          );

          ctx.fillStyle = ping.playerColor || '#F4C15D';
          ctx.fillRect(pcx - 2, pcy - 2, 4, 4);

          const tag = `PING · ${ping.playerName}`;
          ctx.font = 'bold 9px "Pixelify Sans", monospace';
          ctx.textAlign = 'center';
          const tw = ctx.measureText(tag).width + 8;
          ctx.fillStyle = 'rgba(26, 18, 11, 0.92)';
          ctx.fillRect(pcx - tw / 2, pcy - 24, tw, 12);
          ctx.fillStyle = '#F4C15D';
          ctx.fillText(tag, pcx, pcy - 15);
          ctx.restore();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const getTileFromPointer = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (ev.clientX - rect.left) * scaleX;
    const py = (ev.clientY - rect.top) * scaleY;
    const tx = Math.floor(px / CONFIG.TILE_SIZE);
    const ty = Math.floor(py / CONFIG.TILE_SIZE);
    if (tx < 0 || tx >= floor.width || ty < 0 || ty >= floor.height) return null;
    return { x: tx, y: ty };
  };

  return (
    <div ref={wrapperRef} className="flex h-full w-full items-center justify-center">
      <canvas
        ref={canvasRef}
        width={CONFIG.GRID_COLS * CONFIG.TILE_SIZE}
        height={CONFIG.GRID_ROWS * CONFIG.TILE_SIZE}
        data-testid="mining-canvas"
        onMouseMove={(ev) => {
          hoverTileRef.current = getTileFromPointer(ev);
        }}
        onMouseLeave={() => {
          hoverTileRef.current = null;
        }}
        onContextMenu={(ev) => {
          if (mode !== 'playing' || !onTilePing) return;
          ev.preventDefault();
          const pos = getTileFromPointer(ev);
          if (pos) onTilePing(pos.x, pos.y);
        }}
        onClick={(ev) => {
          if (mode !== 'playing') return;
          const pos = getTileFromPointer(ev);
          if (!pos) return;
          if (pingMode && onTilePing) {
            onTilePing(pos.x, pos.y);
          } else {
            onTileClick(pos.x, pos.y);
          }
        }}
        className={`pixel-canvas block select-none ${
          pingMode ? 'cursor-cell' : 'cursor-crosshair'
        }`}
        style={{ width: `${canvasCssSize.w}px`, height: `${canvasCssSize.h}px` }}
      />
    </div>
  );
};
