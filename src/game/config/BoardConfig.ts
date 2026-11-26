import * as THREE from 'three';
import { BoardLink, PlayerPalette, PlayerSetupConfig, PlayerType } from '../types';

export const GRID_SIZE = 10;
export const TILE_SIZE = 1.6;
export const TILE_GAP = 0.06;
export const TILE_HEIGHT = 0.24;
export const BOARD_SPAN = GRID_SIZE * TILE_SIZE;
export const BOARD_HALF = BOARD_SPAN / 2;
export const TILE_TOP_Y = TILE_HEIGHT;
export const FRAME_WIDTH = 0.68;
export const FRAME_WALL_HEIGHT = 0.52;

export const PLAYER_PALETTES: PlayerPalette[] = [
  {
    id: 'crimson',
    label: 'Crimson',
    primaryHex: '#c93838',
    primaryColor: 0xc93838,
    accentColor: 0xe6be6a,
    emissiveColor: 0x5c1414,
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    primaryHex: '#2f6fc4',
    primaryColor: 0x2f6fc4,
    accentColor: 0xdbe6f4,
    emissiveColor: 0x132f57,
  },
  {
    id: 'emerald',
    label: 'Emerald',
    primaryHex: '#258a5c',
    primaryColor: 0x258a5c,
    accentColor: 0xe5c878,
    emissiveColor: 0x0e422a,
  },
  {
    id: 'amber',
    label: 'Amber',
    primaryHex: '#d48d24',
    primaryColor: 0xd48d24,
    accentColor: 0xfff0d4,
    emissiveColor: 0x593909,
  },
];

export const DEFAULT_PLAYER_SETUPS: PlayerSetupConfig[] = [
  { id: 0, name: 'Player 1', type: PlayerType.Human, paletteIndex: 0 },
  { id: 1, name: 'Player 2', type: PlayerType.Human, paletteIndex: 1 },
  { id: 2, name: 'Player 3', type: PlayerType.Bot, paletteIndex: 2 },
  { id: 3, name: 'Player 4', type: PlayerType.Bot, paletteIndex: 3 },
];

/**
 * Carefully curated, non-overlapping 8 Ladders + 8 Snakes across the 10x10 board.
 * Every start and end square is unique for crisp 3D spatial readability and trigger collision.
 */
export const BOARD_LINKS: BoardLink[] = [
  // Ladders (Ascent)
  { id: 'L1', type: 'ladder', from: 4, to: 25, themeIndex: 0 },
  { id: 'L2', type: 'ladder', from: 13, to: 46, themeIndex: 1 },
  { id: 'L3', type: 'ladder', from: 33, to: 49, themeIndex: 0 },
  { id: 'L4', type: 'ladder', from: 42, to: 63, themeIndex: 1 },
  { id: 'L5', type: 'ladder', from: 50, to: 69, themeIndex: 0 },
  { id: 'L6', type: 'ladder', from: 62, to: 81, themeIndex: 1 },
  { id: 'L7', type: 'ladder', from: 74, to: 92, themeIndex: 0 },
  { id: 'L8', type: 'ladder', from: 21, to: 39, themeIndex: 1 },

  // Snakes (Descent)
  { id: 'S1', type: 'snake', from: 27, to: 5, themeIndex: 0 },
  { id: 'S2', type: 'snake', from: 40, to: 3, themeIndex: 1 },
  { id: 'S3', type: 'snake', from: 43, to: 18, themeIndex: 2 },
  { id: 'S4', type: 'snake', from: 54, to: 31, themeIndex: 0 },
  { id: 'S5', type: 'snake', from: 66, to: 45, themeIndex: 1 },
  { id: 'S6', type: 'snake', from: 76, to: 58, themeIndex: 2 },
  { id: 'S7', type: 'snake', from: 89, to: 53, themeIndex: 0 },
  { id: 'S8', type: 'snake', from: 98, to: 79, themeIndex: 1 },
];

export const LINK_BY_START = new Map<number, BoardLink>(
  BOARD_LINKS.map((link) => [link.from, link]),
);

/**
 * Converts a board square (1..100) into row (0..9, bottom to top) and col (0..9, left to right)
 * using classic boustrophedon (zig-zag) Snakes & Ladders numbering.
 */
export function tileToGridCoords(tile: number): { row: number; col: number } {
  const clamped = Math.max(1, Math.min(100, Math.floor(tile)));
  const zeroBased = clamped - 1;
  const row = Math.floor(zeroBased / GRID_SIZE);
  const posInRow = zeroBased % GRID_SIZE;
  const col = row % 2 === 0 ? posInRow : GRID_SIZE - 1 - posInRow;
  return { row, col };
}

/**
 * Converts a board square (1..100) to its exact 3D world center position on the tile top surface.
 * Tile 0 returns a neat staging spot just outside Tile 1.
 */
export function tileToWorldPos(
  tile: number,
  out: THREE.Vector3 = new THREE.Vector3(),
  stagingIndex = 0,
): THREE.Vector3 {
  if (tile <= 0) {
    const startX = -BOARD_HALF - 0.15 + stagingIndex * 0.48;
    const startZ = BOARD_HALF + 0.92;
    return out.set(startX, TILE_TOP_Y - 0.04, startZ);
  }
  const { row, col } = tileToGridCoords(tile);
  const x = -BOARD_HALF + (col + 0.5) * TILE_SIZE;
  const z = BOARD_HALF - (row + 0.5) * TILE_SIZE;
  return out.set(x, TILE_TOP_Y, z);
}

/**
 * Computes radial slot offset for multiple pawns occupying the same square.
 */
export function getTileSlotOffset(
  slotIndex: number,
  totalOnTile: number,
  out: THREE.Vector3 = new THREE.Vector3(),
): THREE.Vector3 {
  if (totalOnTile <= 1) {
    return out.set(0, 0, 0);
  }
  const radius = totalOnTile === 2 ? 0.34 : 0.38;
  const angle = (slotIndex / totalOnTile) * Math.PI * 2 + Math.PI * 0.25;
  return out.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
}
