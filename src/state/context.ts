// The app's store, shared through React context, with one speed trick: a screen only redraws when
// something it actually reads has changed.
//
// The store is one big object that's rebuilt whenever anything changes (a message, someone typing, a
// toast). Handing that object straight to React context made every screen redraw on every change, which
// a laptop hides but a phone doesn't. Instead, the context holds a small "host" that never changes;
// useStore() subscribes to it and remembers which parts of the store this screen read while drawing
// (members, messages, plans…). When the store changes, the screen only redraws if one of those parts
// is different. Actions (sendMessage, rsvp…) always call the newest version, so they're never stale.
import React, { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Store } from './types';
import { perfMark, renders } from '../lib/perfMark';

type Host = {
  get: () => Store;
  subscribe: (cb: () => void) => () => void;
  /** Stable stand-ins for the store's actions, created once per action name. */
  actions: Map<string, (...args: unknown[]) => unknown>;
};

export const StoreContext = createContext<Host | null>(null);

/** Puts a store object into context (use instead of StoreContext.Provider). */
export function StoreHost({ value, children }: { value: Store; children: React.ReactNode }) {
  const current = useRef(value);
  current.current = value; // the newest store is readable straight away (even before the notification)
  const host = useRef<Host | null>(null);
  if (!host.current) {
    const listeners = new Set<() => void>();
    host.current = {
      get: () => current.current,
      subscribe: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      actions: new Map(),
    };
    (host.current as Host & { listeners: Set<() => void> }).listeners = listeners;
  }
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    perfMark('store update', 600);
    for (const cb of [...(host.current as Host & { listeners: Set<() => void> }).listeners]) cb();
  }, [value]);
  return React.createElement(StoreContext.Provider, { value: host.current }, children);
}

export function useStore(): Store {
  const host = useContext(StoreContext);
  if (!host) throw new Error('useStore must be used inside a store provider');
  const used = useRef<Set<string>>(new Set());
  const shown = useRef<Store | null>(null);

  // What this screen sees: the store as it was last drawn, unless something it reads has changed.
  const snapshot = () => {
    const next = host.get();
    const prev = shown.current;
    if (prev && prev !== next) {
      let changed = false;
      for (const key of used.current) {
        const a = (prev as Record<string, unknown>)[key];
        const b = (next as Record<string, unknown>)[key];
        if (typeof a === 'function' && typeof b === 'function') continue; // actions are always the newest
        if (!Object.is(a, b)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
    }
    shown.current = next;
    return next;
  };
  const store = useSyncExternalStore(host.subscribe, snapshot, snapshot);

  renders.n += 1;
  // Start recording afresh for this drawing; every part read below is remembered.
  used.current = new Set();
  return new Proxy(store, {
    get(target, key, receiver) {
      if (typeof key !== 'string') return Reflect.get(target, key, receiver);
      used.current.add(key);
      const value = (target as Record<string, unknown>)[key];
      if (typeof value !== 'function') return value;
      let action = host.actions.get(key);
      if (!action) {
        action = (...args: unknown[]) => {
          const fn = (host.get() as Record<string, unknown>)[key];
          return typeof fn === 'function' ? fn(...args) : undefined;
        };
        host.actions.set(key, action);
      }
      return action;
    },
  });
}
