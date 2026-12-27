export interface DropRateConfig {
  tumblestone: number;
  ironChunk: number;
  shardBiru: number;
  shardKuning: number;
  shardMerah: number;
  shardHijau: number;
  nothing: number;
}

export interface UpgradeCost {
  level: number;
  ironChunk: number;
  tumblestone: number;
  bonus: number;
}

export const CONFIG = {
  // Owlbear Rodeo metadata & action dimensions
  METADATA_KEY: 'com.yourname.mining-game/state',
  LOBBY_KEY_PREFIX: 'com.yourname.mining-game/lobby:',
  SYNC_BROADCAST_CHANNEL: 'com.yourname.mining-game/sync',
  LOCAL_STORAGE_KEY: 'com.yourname.mining-game/mock-state',
  MOCK_LOBBY_STORAGE_KEY: 'com.yourname.mining-game/mock-lobby',
  FULLSCREEN_MODAL_ID: 'com.yourname.mining-game/fullscreen',
  OBR_LAUNCHER_WIDTH: 340,
  OBR_LAUNCHER_HEIGHT: 264,
  OBR_POPOVER_WIDTH: 1200,
  OBR_POPOVER_HEIGHT: 760,

  // Grid & Canvas dimensions
  GRID_COLS: 20,
  GRID_ROWS: 14,
  TILE_SIZE: 32,

  // Floor generation defaults
  STONE_SPAWN_RATIO: 0.35,
  BERISI_STONE_RATIO: 0.6,
  RICH_VEIN_RATIO: 0.12,
  STONE_HP_MIN: 10,
  STONE_HP_MAX: 15,
  HARD_STONE_HP_THRESHOLD: 13,
  CHECKPOINT_INTERVAL: 5,

  // Turn & Action defaults
  DEFAULT_MOVE_PER_TURN: 10,
  ACTIONS_PER_TURN: 2,
  DEFAULT_INVESTIGATION_DC: 12,
  INVESTIGATION_STR_BONUS: 2,
  STAIRS_HINT_RADIUS: 2.5,
  PING_DURATION_MS: 5000,
  FAILED_MINE_DAMAGE: 2,
  NAT1_EXTRA_FUEL_LOSS: 1,
  ROLL_LOG_LIMIT: 20,

  // Light & Fuel defaults (1 tile = 5 ft; starts at 15 ft / 3 tiles, shrinks toward 10 ft / 2 tiles)
  DEFAULT_BASE_FUEL: 20,
  FUEL_COST_PER_TURN: 1,
  BASE_LIGHT_RADIUS: 3,
  MIN_LIGHT_RADIUS: 2,
  LIGHT_RADIUS_DROP_INTERVAL: 5,
  LIGHT_STAGE_HIGH_FACTOR: 1.0,
  LIGHT_STAGE_MID_FACTOR: 0.7,
  LIGHT_STAGE_LOW_FACTOR: 0.45,
  LIGHT_STAGE_HIGH_THRESHOLD: 2 / 3,
  LIGHT_STAGE_MID_THRESHOLD: 1 / 3,

  // Character modifier bounds
  MODIFIER_MIN: -5,
  MODIFIER_MAX: 10,

  // Progression defaults
  STONES_PER_MINING_LEVEL: 10,
  STARTING_FUEL_PER_LEVEL: 1,
  MAX_PICKAXE_LEVEL: 3,
  MAX_LAMP_LEVEL: 2,

  PICKAXE_UPGRADES: [
    { level: 1, ironChunk: 3, tumblestone: 2, bonus: 1 },
    { level: 2, ironChunk: 6, tumblestone: 5, bonus: 2 },
    { level: 3, ironChunk: 10, tumblestone: 8, bonus: 3 },
  ] as UpgradeCost[],

  LAMP_RADIUS_UPGRADES: [
    { level: 1, ironChunk: 2, tumblestone: 4, bonus: 1 },
    { level: 2, ironChunk: 5, tumblestone: 8, bonus: 2 },
  ] as UpgradeCost[],

  LAMP_FUEL_UPGRADES: [
    { level: 1, ironChunk: 3, tumblestone: 3, bonus: 5 },
    { level: 2, ironChunk: 6, tumblestone: 6, bonus: 10 },
  ] as UpgradeCost[],

  // Drop tables (must sum to 100)
  NORMAL_DROP_RATES: {
    tumblestone: 45,
    ironChunk: 35,
    shardBiru: 4,
    shardKuning: 4,
    shardMerah: 4,
    shardHijau: 4,
    nothing: 4,
  } as DropRateConfig,

  HARD_DROP_RATES: {
    tumblestone: 32,
    ironChunk: 32,
    shardBiru: 8,
    shardKuning: 8,
    shardMerah: 8,
    shardHijau: 8,
    nothing: 4,
  } as DropRateConfig,

  IRON_CHUNK_MIN_QTY: 1,
  IRON_CHUNK_MAX_QTY: 2,

  // Mock players for browser preview
  MOCK_PLAYERS: [
    { id: 'mock-gm', name: 'Bima (GM)', color: '#F59E0B', role: 'GM' as const },
    { id: 'mock-p1', name: 'Sari', color: '#38BDF8', role: 'PLAYER' as const },
    { id: 'mock-p2', name: 'Raka', color: '#34D399', role: 'PLAYER' as const },
    { id: 'mock-p3', name: 'Laras', color: '#FB7185', role: 'PLAYER' as const },
  ],
} as const;
