import OBR, { Player as ObrPlayer } from '@owlbear-rodeo/sdk';
import { CONFIG } from '../config';
import {
  MiningGameState,
  PlatformPlayer,
  PlayerLobbyEntry,
  SyncBroadcastMessage,
} from '../game/types';
import { PlatformAdapter } from './PlatformAdapter';

function extractLobbyEntries(
  metadata: Record<string, unknown>
): Record<string, PlayerLobbyEntry> {
  const result: Record<string, PlayerLobbyEntry> = {};
  for (const [key, val] of Object.entries(metadata)) {
    if (!key.startsWith(CONFIG.LOBBY_KEY_PREFIX)) continue;
    if (!val || typeof val !== 'object') continue;
    const entry = val as PlayerLobbyEntry;
    if (typeof entry.playerId === 'string' && entry.playerId) {
      result[entry.playerId] = entry;
    }
  }
  return result;
}

function mapObrPlayer(p: ObrPlayer): PlatformPlayer {
  return {
    id: p.id,
    name: p.name || 'Penambang',
    color: p.color || '#F59E0B',
    role: p.role === 'GM' ? 'GM' : 'PLAYER',
  };
}

function mergePartyPlayers(
  current: PlatformPlayer,
  others: ObrPlayer[]
): PlatformPlayer[] {
  const map = new Map<string, PlatformPlayer>();
  map.set(current.id, current);
  for (const o of others) {
    map.set(o.id, mapObrPlayer(o));
  }
  return Array.from(map.values()).sort((a, b) => a.id.localeCompare(b.id));
}

export class OwlbearAdapter implements PlatformAdapter {
  readonly isMock = false;
  private readyPromise: Promise<void> | null = null;

  init(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = new Promise<void>((resolve) => {
        if (OBR.isReady) {
          resolve();
        } else {
          OBR.onReady(() => resolve());
        }
      });
    }
    return this.readyPromise;
  }

  async getCurrentPlayer(): Promise<PlatformPlayer> {
    await this.init();
    const [id, name, color, role] = await Promise.all([
      OBR.player.getId(),
      OBR.player.getName(),
      OBR.player.getColor(),
      OBR.player.getRole(),
    ]);
    return {
      id,
      name: name || 'Penambang',
      color: color || '#F59E0B',
      role: role === 'GM' ? 'GM' : 'PLAYER',
    };
  }

  async getPartyPlayers(): Promise<PlatformPlayer[]> {
    await this.init();
    const [current, others] = await Promise.all([
      this.getCurrentPlayer(),
      OBR.party.getPlayers(),
    ]);
    return mergePartyPlayers(current, others);
  }

  onPartyChange(callback: (players: PlatformPlayer[]) => void): () => void {
    let active = true;
    const unsubParty = OBR.party.onChange(async (others) => {
      if (!active) return;
      const current = await this.getCurrentPlayer();
      if (!active) return;
      callback(mergePartyPlayers(current, others));
    });
    return () => {
      active = false;
      unsubParty();
    };
  }

  async getState(): Promise<MiningGameState | null> {
    await this.init();
    const metadata = await OBR.room.getMetadata();
    const raw = metadata[CONFIG.METADATA_KEY];
    if (!raw || typeof raw !== 'object') return null;
    return raw as MiningGameState;
  }

  async setState(state: MiningGameState): Promise<void> {
    await this.init();
    try {
      await OBR.room.setMetadata({
        [CONFIG.METADATA_KEY]: state,
      });
    } catch {
      // Non-GM players may lack room metadata write permission; state still syncs via OBR.broadcast
    }
  }

  onStateChange(callback: (state: MiningGameState | null) => void): () => void {
    return OBR.room.onMetadataChange((metadata) => {
      const raw = metadata[CONFIG.METADATA_KEY];
      if (!raw || typeof raw !== 'object') {
        callback(null);
      } else {
        callback(raw as MiningGameState);
      }
    });
  }

  async getLobbyEntries(): Promise<Record<string, PlayerLobbyEntry>> {
    await this.init();
    const metadata = await OBR.room.getMetadata();
    return extractLobbyEntries(metadata as Record<string, unknown>);
  }

  async setPlayerLobbyEntry(entry: PlayerLobbyEntry): Promise<void> {
    await this.init();
    try {
      await OBR.room.setMetadata({
        [`${CONFIG.LOBBY_KEY_PREFIX}${entry.playerId}`]: entry,
      });
    } catch {
      // Non-GM players may lack room metadata write permission; lobby entry also syncs via broadcast
    }
    await this.sendSyncMessage({
      kind: 'lobby_entry',
      entry,
      senderId: entry.playerId,
    });
  }

  async clearLobbyEntries(): Promise<void> {
    await this.init();
    try {
      const metadata = await OBR.room.getMetadata();
      const patch: Record<string, undefined> = {};
      for (const key of Object.keys(metadata)) {
        if (key.startsWith(CONFIG.LOBBY_KEY_PREFIX)) {
          patch[key] = undefined;
        }
      }
      if (Object.keys(patch).length > 0) {
        await OBR.room.setMetadata(patch);
      }
    } catch {
      // Ignore if restricted
    }
  }

  onLobbyChange(callback: (entries: Record<string, PlayerLobbyEntry>) => void): () => void {
    return OBR.room.onMetadataChange((metadata) => {
      callback(extractLobbyEntries(metadata as Record<string, unknown>));
    });
  }

  async sendSyncMessage(message: SyncBroadcastMessage): Promise<void> {
    await this.init();
    try {
      await OBR.broadcast.sendMessage(CONFIG.SYNC_BROADCAST_CHANNEL, message, {
        destination: 'REMOTE',
      });
    } catch {
      // Ignore transient broadcast errors
    }
  }

  onSyncMessage(callback: (message: SyncBroadcastMessage) => void): () => void {
    return OBR.broadcast.onMessage(CONFIG.SYNC_BROADCAST_CHANNEL, (event) => {
      const data = event.data as SyncBroadcastMessage | null;
      if (data && typeof data === 'object' && 'kind' in data) {
        callback(data);
      }
    });
  }

  async setActionSize(width: number, height: number): Promise<void> {
    await this.init();
    try {
      await Promise.all([OBR.action.setWidth(width), OBR.action.setHeight(height)]);
    } catch {
      // Ignore if extension popover resize is restricted in host context
    }
  }

  async openFullscreenModal(): Promise<void> {
    await this.init();
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'fullscreen');
    await OBR.modal.open({
      id: CONFIG.FULLSCREEN_MODAL_ID,
      url: url.toString(),
      fullScreen: true,
      hidePaper: true,
    });
    try {
      await OBR.action.close();
    } catch {
      // Ignore if popover cannot be closed programmatically
    }
  }

  async closeFullscreenModal(): Promise<void> {
    await this.init();
    try {
      await OBR.modal.close(CONFIG.FULLSCREEN_MODAL_ID);
    } catch {
      // Ignore if modal is already closed
    }
  }

  async closeActionPopover(): Promise<void> {
    await this.init();
    try {
      await OBR.action.close();
    } catch {
      // Ignore if popover cannot be closed programmatically
    }
  }
}
