import OBR, { Player as ObrPlayer } from '@owlbear-rodeo/sdk';
import { CONFIG } from '../config';
import { MiningGameState, PlatformPlayer } from '../game/types';
import { PlatformAdapter } from './PlatformAdapter';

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
    await OBR.room.setMetadata({
      [CONFIG.METADATA_KEY]: state,
    });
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

  async setActionSize(width: number, height: number): Promise<void> {
    await this.init();
    try {
      await Promise.all([OBR.action.setWidth(width), OBR.action.setHeight(height)]);
    } catch {
      // TODO(verify): Ignore if extension popover resize is restricted in host context
    }
  }
}
