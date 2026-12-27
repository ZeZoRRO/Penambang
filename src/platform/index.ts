import OBR from '@owlbear-rodeo/sdk';
import { MockAdapter } from './MockAdapter';
import { OwlbearAdapter } from './OwlbearAdapter';
import { PlatformAdapter } from './PlatformAdapter';

let cachedAdapter: PlatformAdapter | null = null;

export function getPlatformAdapter(): PlatformAdapter {
  if (!cachedAdapter) {
    cachedAdapter = OBR.isAvailable ? new OwlbearAdapter() : new MockAdapter();
  }
  return cachedAdapter;
}

export type { PlatformAdapter };
