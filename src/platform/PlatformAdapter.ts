import {
  MiningGameState,
  PlatformPlayer,
  PlayerLobbyEntry,
  PlayerRole,
  SyncBroadcastMessage,
} from '../game/types';

export interface PlatformAdapter {
  readonly isMock: boolean;
  init(): Promise<void>;
  getCurrentPlayer(): Promise<PlatformPlayer>;
  getPartyPlayers(): Promise<PlatformPlayer[]>;
  onPartyChange(callback: (players: PlatformPlayer[]) => void): () => void;
  getState(): Promise<MiningGameState | null>;
  setState(state: MiningGameState): Promise<void>;
  onStateChange(callback: (state: MiningGameState | null) => void): () => void;
  getLobbyEntries(): Promise<Record<string, PlayerLobbyEntry>>;
  setPlayerLobbyEntry(entry: PlayerLobbyEntry): Promise<void>;
  clearLobbyEntries(): Promise<void>;
  onLobbyChange(callback: (entries: Record<string, PlayerLobbyEntry>) => void): () => void;
  sendSyncMessage(message: SyncBroadcastMessage): Promise<void>;
  onSyncMessage(callback: (message: SyncBroadcastMessage) => void): () => void;
  setActionSize(width: number, height: number): Promise<void>;
  openFullscreenModal(): Promise<void>;
  closeFullscreenModal(): Promise<void>;
  closeActionPopover(): Promise<void>;

  // Dev/Mock-only helpers (no-op in OwlbearAdapter)
  switchMockActor?(playerId: string): void;
  setMockRoleOverride?(role: PlayerRole): void;
  clearMockStorage?(): void;
}
