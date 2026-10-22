// Keeps a screen alive but asleep. While `freeze` is on, React hides the screen and skips updating it
// (it keeps its state, scroll position and images), so switching back to it is instant and a hidden screen
// never slows down the visible one. This is the same trick navigation libraries use for tabs.
import React, { Suspense, useRef } from 'react';

type Cache = { promise?: Promise<void>; resolve?: () => void };

function Suspender({ freeze, children }: { freeze: boolean; children: React.ReactNode }) {
  const cache = useRef<Cache>({}).current;
  if (freeze) {
    if (!cache.promise) cache.promise = new Promise<void>((resolve) => (cache.resolve = resolve));
    throw cache.promise; // React shows nothing new and keeps the last screen (hidden) until thawed
  }
  if (cache.promise) {
    cache.resolve?.();
    cache.promise = undefined;
  }
  return <>{children}</>;
}

export function Freeze({ freeze, children }: { freeze: boolean; children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Suspender freeze={freeze}>{children}</Suspender>
    </Suspense>
  );
}
