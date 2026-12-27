import { MiningGameState, PlatformPlayer, PlayerRole } from '../game/types';

export interface PlatformAdapter {
  readonly isMock: boolean;
  init(): Promise<void>;
  getCurrentPlayer(): Promise<PlatformPlayer>;
  getPartyPlayers(): Promise<PlatformPlayer[]>;
  onPartyChange(callback: (players: PlatformPlayer[]) => void): () => void;
  getState(): Promise<MiningGameState | null>;
  setState(state: MiningGameState): Promise<void>;
  onStateChange(callback: (state: MiningGameState | null) => void): () => void;
  setActionSize(width: number, height: number): Promise<void>;

  // Dev/Mock-only helpers (no-op in OwlbearAdapter)
  switchMockActor?(playerId: string): void;
  setMockRoleOverride?(role: PlayerRole): void;
  clearMockStorage?(): void;
}
