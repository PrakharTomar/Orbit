// Where the app tour can point (and how the app scrolls a tab back to the top when you leave it). A screen marks a thing with ref={spot('today.ring')}, and the tour finds
// it by that name, measures it on screen and shines its spotlight there. Scrolling tabs also register
// how to scroll, so the tour can bring something below the fold into view first.
//
// Every target named in steps.ts must be marked somewhere with spot('…'): scripts/tour-check.mjs fails
// the build otherwise, so the tour can't quietly break when a screen changes.
import { RefObject, useEffect } from 'react';
import type { ScrollViewInstance } from 'react-native';

type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };

const nodes = new Map<string, Measurable>();
const setters = new Map<string, (n: unknown) => void>();

/** A ref for the thing called `id` (stable, so it can go straight into ref={…}). */
export function spot(id: string): (n: unknown) => void {
  let set = setters.get(id);
  if (!set) {
    set = (n: unknown) => {
      if (n && typeof (n as Measurable).measureInWindow === 'function') nodes.set(id, n as Measurable);
      else nodes.delete(id);
    };
    setters.set(id, set);
  }
  return set;
}

export type Rect = { x: number; y: number; w: number; h: number };

/** A ref for a whole tab (`frame.today`…) and for the area the tabs sit in (`pager`), set in App.tsx. */
export const tabFrame = (tab: string) => spot(`frame.${tab}`);
export const pagerFrame = spot('pager');

/**
 * Where `id` is on screen right now (null if it isn't showing). For something inside a tab, pass the tab.
 *
 * Why the tab matters: the tabs sit side by side on one strip that the phone slides on its animation
 * thread when you swipe or switch. Android's "where is this on screen?" doesn't see that slide, so it can
 * think a tab is still where it was when it was first set up (one screen to the right, say) and the
 * spotlight lands in a corner. So a thing in a tab is measured against its own tab (both are off by the
 * same amount, which cancels out), and that is placed where tabs are shown: the page area.
 */
export async function measureSpot(id: string, tab?: string): Promise<Rect | null> {
  const target = await measureNode(id);
  if (!target || !tab) return target;
  const [frame, page] = await Promise.all([measureNode(`frame.${tab}`), measureNode('pager')]);
  if (!frame || !page) return target;
  return { x: target.x - frame.x + page.x, y: target.y - frame.y + page.y, w: target.w, h: target.h };
}

function measureNode(id: string): Promise<Rect | null> {
  const node = nodes.get(id);
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: Rect | null) => {
      if (!done) {
        done = true;
        resolve(r);
      }
    };
    setTimeout(() => finish(null), 600); // a view that never answers counts as not showing
    try {
      node.measureInWindow((x, y, w, h) => finish(w > 0 && h > 0 ? { x, y, w, h } : null));
    } catch {
      finish(null);
    }
  });
}

type Scroller = { scrollTo: (y: number, animated?: boolean) => void; offset: () => number };
const scrollers = new Map<string, Scroller>();

/** Lets the tour scroll this tab (its main scrolling list and the ref that tracks how far it's scrolled). */
export function useTourScroll(tab: string, scroll: RefObject<ScrollViewInstance | null>, offset: RefObject<number>) {
  useEffect(() => {
    scrollers.set(tab, {
      scrollTo: (y, animated = true) => scroll.current?.scrollTo({ y: Math.max(0, y), animated }),
      offset: () => offset.current ?? 0,
    });
    return () => {
      scrollers.delete(tab);
    };
  }, [tab, scroll, offset]);
}

export const tourScroller = (tab: string) => scrollers.get(tab);
