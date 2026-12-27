import { CONFIG } from '../config';
import {
  MiningGameState,
  PlatformPlayer,
  PlayerLobbyEntry,
  PlayerRole,
  SyncBroadcastMessage,
} from '../game/types';
import { PlatformAdapter } from './PlatformAdapter';

const ACTOR_STORAGE_KEY = 'com.yourname.mining-game/mock-actor';
const ROLE_STORAGE_KEY = 'com.yourname.mining-game/mock-role';
const SYNC_CHANNEL_NAME = 'com.yourname.mining-game/mock-sync';

type SyncMessage =
  | { kind: 'state'; payload: MiningGameState | null }
  | { kind: 'lobby'; payload: Record<string, PlayerLobbyEntry> }
  | { kind: 'sync'; payload: SyncBroadcastMessage };

export class MockAdapter implements PlatformAdapter {
  readonly isMock = true;
  private stateListeners = new Set<(state: MiningGameState | null) => void>();
  private lobbyListeners = new Set<(entries: Record<string, PlayerLobbyEntry>) => void>();
  private syncListeners = new Set<(message: SyncBroadcastMessage) => void>();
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
        } else if (ev.key === CONFIG.MOCK_LOBBY_STORAGE_KEY) {
          this.notifyLobby();
        }
      });
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
          this.channel.onmessage = (ev) => {
            const msg = ev.data as SyncMessage | MiningGameState | null;
            if (msg && typeof msg === 'object' && 'kind' in msg) {
              if (msg.kind === 'lobby') {
                this.notifyLobby(msg.payload ?? {});
              } else if (msg.kind === 'sync') {
                this.notifySync(msg.payload);
              } else {
                this.notifyState(msg.payload ?? null);
              }
            } else {
              this.notifyState((msg as MiningGameState | null) ?? null);
            }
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
      this.channel?.postMessage({ kind: 'state', payload: state } satisfies SyncMessage);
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

  async getLobbyEntries(): Promise<Record<string, PlayerLobbyEntry>> {
    const raw = this.safeReadStorage(CONFIG.MOCK_LOBBY_STORAGE_KEY);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw) as Record<string, PlayerLobbyEntry>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  async setPlayerLobbyEntry(entry: PlayerLobbyEntry): Promise<void> {
    const current = await this.getLobbyEntries();
    const next: Record<string, PlayerLobbyEntry> = {
      ...current,
      [entry.playerId]: entry,
    };
    this.safeWriteStorage(CONFIG.MOCK_LOBBY_STORAGE_KEY, JSON.stringify(next));
    try {
      this.channel?.postMessage({ kind: 'lobby', payload: next } satisfies SyncMessage);
    } catch {
      // Ignore BroadcastChannel errors
    }
    this.notifyLobby(next);
  }

  async clearLobbyEntries(): Promise<void> {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(CONFIG.MOCK_LOBBY_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
    try {
      this.channel?.postMessage({ kind: 'lobby', payload: {} } satisfies SyncMessage);
    } catch {
      // Ignore
    }
    this.notifyLobby({});
  }

  onLobbyChange(callback: (entries: Record<string, PlayerLobbyEntry>) => void): () => void {
    this.lobbyListeners.add(callback);
    return () => {
      this.lobbyListeners.delete(callback);
    };
  }

  async sendSyncMessage(message: SyncBroadcastMessage): Promise<void> {
    try {
      this.channel?.postMessage({ kind: 'sync', payload: message } satisfies SyncMessage);
    } catch {
      // Ignore BroadcastChannel errors
    }
  }

  onSyncMessage(callback: (message: SyncBroadcastMessage) => void): () => void {
    this.syncListeners.add(callback);
    return () => {
      this.syncListeners.delete(callback);
    };
  }

  async setActionSize(_width: number, _height: number): Promise<void> {
    return;
  }

  async openFullscreenModal(): Promise<void> {
    return;
  }

  async closeFullscreenModal(): Promise<void> {
    return;
  }

  async closeActionPopover(): Promise<void> {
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
        localStorage.removeItem(CONFIG.MOCK_LOBBY_STORAGE_KEY);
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
      this.channel?.postMessage({ kind: 'state', payload: null } satisfies SyncMessage);
      this.channel?.postMessage({ kind: 'lobby', payload: {} } satisfies SyncMessage);
    } catch {
      // Ignore
    }
    this.notifyLobby({});
    this.notifyState(null);
  }

  private async notifyState(explicitState?: MiningGameState | null): Promise<void> {
    const state = explicitState !== undefined ? explicitState : await this.getState();
    for (const cb of this.stateListeners) {
      cb(state);
    }
  }

  private async notifyLobby(explicitEntries?: Record<string, PlayerLobbyEntry>): Promise<void> {
    const entries = explicitEntries !== undefined ? explicitEntries : await this.getLobbyEntries();
    for (const cb of this.lobbyListeners) {
      cb(entries);
    }
  }

  private notifySync(message: SyncBroadcastMessage): void {
    for (const cb of this.syncListeners) {
      cb(message);
    }
  }

  private notifyParty(): void {
    const party = CONFIG.MOCK_PLAYERS.map((p) => ({ ...p }));
    for (const cb of this.partyListeners) {
      cb(party);
    }
  }
}
