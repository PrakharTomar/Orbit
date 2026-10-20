// Picks the data source: the real backend on phones and the hosted web version, otherwise the demo group.
import React from 'react';
import { Platform } from 'react-native';
import { isLive, webLive } from '../config';
import { LiveStoreProvider } from './liveStore';
import { SampleStoreProvider } from './sampleStore';

export { useStore } from './context';

export function StoreProvider({ children }: { children: React.ReactNode }) {
  // EXPO_PUBLIC_SAMPLE_APP is only set for the emulator test build, which uses the demo group.
  const sampleApp = process.env.EXPO_PUBLIC_SAMPLE_APP === '1';
  if (isLive && !sampleApp && (Platform.OS !== 'web' || webLive)) return <LiveStoreProvider>{children}</LiveStoreProvider>;
  return <SampleStoreProvider>{children}</SampleStoreProvider>;
}
