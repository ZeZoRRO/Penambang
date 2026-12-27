import { DropRateConfig } from '../config';

export type PlayerRole = 'GM' | 'PLAYER';

export type ItemId =
  | 'tumblestone'
  | 'ironChunk'
  | 'shardBiru'
  | 'shardKuning'
  | 'shardMerah'
  | 'shardHijau';

export type InventoryMap = Record<ItemId, number>;

export type ActionTool = 'investigasi' | 'tambang';

export interface PlatformPlayer {
  id: string;
  name: string;
  color: string;
  role: PlayerRole;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  role: PlayerRole;
  x: number;
  y: number;
  strMod: number;
  invMod: number;
  fuel: number;
  pickaxeLevel: number;
  lampRadiusLevel: number;
  lampFuelLevel: number;
  stonesBroken: number;
  inventory: InventoryMap;
  roundEnded: boolean;
}

export interface InvestigationResult {
  status: 'berisi' | 'plain' | 'unclear';
  hardness?: 'lunak' | 'keras';
  hasBonus: boolean;
  nearStairs?: boolean;
  isRichVein?: boolean;
}

export interface FloorChanges {
  damaged: Record<string, number>;
  broken: Record<string, boolean>;
  investigated: Record<string, InvestigationResult>;
}

export interface GameSettings {
  investigationDc: number;
  movePerTurn: number;
  baseFuel: number;
  startingFloor: number;
  normalDropRates: DropRateConfig;
  hardDropRates: DropRateConfig;
}

export interface RollLogEntry {
  id: string;
  timestamp: number;
  playerId: string;
  playerName: string;
  playerColor: string;
  action: 'investigasi' | 'tambang';
  d20: number;
  modifier: number;
  total: number;
  targetLabel: string;
  success: boolean;
  resultText: string;
  nat?: 1 | 20;
  dropItem?: ItemId;
  dropQty?: number;
  isShardDrop?: boolean;
}

export type SessionPhase = 'lobby' | 'waiting' | 'playing' | 'summary';

export interface MapPing {
  id: string;
  x: number;
  y: number;
  playerId: string;
  playerName: string;
  playerColor: string;
  createdAt: number;
}

export interface MiningGameState {
  version: number;
  sessionPhase: SessionPhase;
  roomCode: string;
  roomSeed: number;
  floorNumber: number;
  checkpointFloor: number;
  settings: GameSettings;
  players: Record<string, PlayerState>;
  turnOrder: string[];
  lobbyJoined: Record<string, boolean>;
  lobbyReady: Record<string, boolean>;
  lobbyResetAt?: number;
  revision?: number;
  turnEpoch?: number;
  updatedAt?: number;
  activePlayerId: string | null;
  turnMovesLeft: number;
  turnActionsLeft: number;
  floorChanges: FloorChanges;
  stairsRevealed: boolean;
  stairsApproved: boolean;
  activePing?: MapPing | null;
  rollLog: RollLogEntry[];
}

export interface PlayerLobbyEntry {
  roomCode: string;
  roomResetAt: number;
  playerId: string;
  name: string;
  color: string;
  role: PlayerRole;
  joined: boolean;
  ready: boolean;
  strMod: number;
  invMod: number;
  updatedAt: number;
}

export interface PlayerMovePacket {
  roomCode: string;
  lobbyResetAt: number;
  floorNumber: number;
  turnEpoch: number;
  revision: number;
  playerId: string;
  x: number;
  y: number;
  turnMovesLeft: number;
  updatedAt: number;
}

export type SyncBroadcastMessage =
  | { kind: 'state_update'; state: MiningGameState; senderId: string; senderRole: PlayerRole }
  | { kind: 'player_move'; packet: PlayerMovePacket; senderId: string }
  | { kind: 'lobby_entry'; entry: PlayerLobbyEntry; senderId: string }
  | { kind: 'sync_request'; senderId: string };

export type TileKind =
  | 'void'
  | 'wall'
  | 'cliff'
  | 'water'
  | 'floor'
  | 'step'
  | 'entrance'
  | 'entryStairs'
  | 'stone';

export type TileSurface = 'dirt' | 'plateau';

export type CaveArchetype = 'organic_alcoves' | 'cliff_corridors';

export interface StoneData {
  isBerisi: boolean;
  isRichVein?: boolean;
  /**
   * UI-level secrecy: stone HP is computed deterministically from the floor seed
   * and MUST NEVER be exposed to non-GM players in the UI or roll logs.
   */
  maxHp: number;
  hardness: 'lunak' | 'keras';
  hasStairs: boolean;
  variant: 0 | 1 | 2;
}

export interface GeneratedTile {
  x: number;
  y: number;
  kind: TileKind;
  surface: TileSurface;
  sunken?: boolean;
  stone?: StoneData;
}

export interface GeneratedFloor {
  width: number;
  height: number;
  archetype: CaveArchetype;
  tiles: GeneratedTile[][];
  spawnPositions: Array<{ x: number; y: number }>;
  stairsPos: { x: number; y: number };
  entrancePos?: { x: number; y: number };
}

export interface ActionFeedback {
  type: 'info' | 'crack' | 'break' | 'shard' | 'investigate' | 'error';
  tileX?: number;
  tileY?: number;
  message: string;
  isShard?: boolean;
  nat?: 1 | 20;
}
