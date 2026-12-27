import { CONFIG } from '../config';
import { MiningGameState, PlatformPlayer, PlayerRole } from '../game/types';
import { PlatformAdapter } from './PlatformAdapter';

const ACTOR_STORAGE_KEY = 'com.yourname.mining-game/mock-actor';
const ROLE_STORAGE_KEY = 'com.yourname.mining-game/mock-role';
const SYNC_CHANNEL_NAME = 'com.yourname.mining-game/mock-sync';

export class MockAdapter implements PlatformAdapter {
  readonly isMock = true;
  private stateListeners = new Set<(state: MiningGameState | null) => void>();
  private partyListeners = new Set<(players: PlatformPlayer[]) => void>();
  private currentActorId: string;
  private roleOverride: PlayerRole | null;
  private channel: BroadcastChannel | null = null;

  constructor() {
    const savedActor = this.safeReadStorage(ACTOR_STORAGE_KEY);
    const validActor = CONFIG.MOCK_PLAYERS.find((p) => p.id === savedActor);
    // Default to first simulated player so turn gameplay works right away
    this.currentActorId = validActor ? validActor.id : 'mock-p1';

    const savedRole = this.safeReadStorage(ROLE_STORAGE_KEY);
    this.roleOverride = savedRole === 'GM' || savedRole === 'PLAYER' ? savedRole : null;

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (ev) => {
        if (ev.key === CONFIG.LOCAL_STORAGE_KEY) {
          this.notifyState();
        }
      });
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
          this.channel.onmessage = (ev) => {
            this.notifyState(ev.data ?? null);
          };
        } catch {
          this.channel = null;
        }
      }
    }
  }

  private safeReadStorage(key: string): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  private safeWriteStorage(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  async init(): Promise<void> {
    return;
  }

  async getCurrentPlayer(): Promise<PlatformPlayer> {
    const base =
      CONFIG.MOCK_PLAYERS.find((p) => p.id === this.currentActorId) ?? CONFIG.MOCK_PLAYERS[1];
    return {
      ...base,
      role: this.roleOverride ?? base.role,
    };
  }

  async getPartyPlayers(): Promise<PlatformPlayer[]> {
    return CONFIG.MOCK_PLAYERS.map((p) => ({ ...p }));
  }

  onPartyChange(callback: (players: PlatformPlayer[]) => void): () => void {
    this.partyListeners.add(callback);
    return () => {
      this.partyListeners.delete(callback);
    };
  }

  async getState(): Promise<MiningGameState | null> {
    const raw = this.safeReadStorage(CONFIG.LOCAL_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as MiningGameState;
    } catch {
      return null;
    }
  }

  async setState(state: MiningGameState): Promise<void> {
    this.safeWriteStorage(CONFIG.LOCAL_STORAGE_KEY, JSON.stringify(state));
    try {
      this.channel?.postMessage(state);
    } catch {
      // Ignore BroadcastChannel errors
    }
    this.notifyState(state);
  }

  onStateChange(callback: (state: MiningGameState | null) => void): () => void {
    this.stateListeners.add(callback);
    return () => {
      this.stateListeners.delete(callback);
    };
  }

  async setActionSize(_width: number, _height: number): Promise<void> {
    return;
  }

  switchMockActor(playerId: string): void {
    const found = CONFIG.MOCK_PLAYERS.find((p) => p.id === playerId);
    if (!found) return;
    this.currentActorId = found.id;
    this.roleOverride = found.role;
    this.safeWriteStorage(ACTOR_STORAGE_KEY, found.id);
    this.safeWriteStorage(ROLE_STORAGE_KEY, found.role);
    this.notifyParty();
  }

  setMockRoleOverride(role: PlayerRole): void {
    this.roleOverride = role;
    this.safeWriteStorage(ROLE_STORAGE_KEY, role);
    this.notifyParty();
  }

  clearMockStorage(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(CONFIG.LOCAL_STORAGE_KEY);
      }
      if (typeof sessionStorage !== 'undefined') {
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith('com.yourname.mining-game/'))
          .forEach((k) => sessionStorage.removeItem(k));
      }
    } catch {
      // Ignore
    }
    try {
      this.channel?.postMessage(null);
    } catch {
      // Ignore
    }
    this.notifyState(null);
  }

  private async notifyState(explicitState?: MiningGameState | null): Promise<void> {
    const state = explicitState !== undefined ? explicitState : await this.getState();
    for (const cb of this.stateListeners) {
      cb(state);
    }
  }

  private notifyParty(): void {
    const party = CONFIG.MOCK_PLAYERS.map((p) => ({ ...p }));
    for (const cb of this.partyListeners) {
      cb(party);
    }
  }
}
