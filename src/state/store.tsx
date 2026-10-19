// Picks the data source: the real backend on phones and the hosted web version, otherwise the demo group.
import React from 'react';
import { Platform } from 'react-native';
import { isLive, webLive } from '../config';
import { LiveStoreProvider } from './liveStore';
import { SampleStoreProvider } from './sampleStore';

export { useStore } from './context';

export function StoreProvider({ children }: { children: React.ReactNode }) {
  if (isLive && (Platform.OS !== 'web' || webLive)) return <LiveStoreProvider>{children}</LiveStoreProvider>;
  return <SampleStoreProvider>{children}</SampleStoreProvider>;
}
