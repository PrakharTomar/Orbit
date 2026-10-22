// Tabs stay alive in the background (so switching is instant), but each time you come back to one it
// should look fresh: scrolled to the top. The app counts visits per tab and hands the count down.
import React, { useContext, useLayoutEffect, useRef } from 'react';

export const TabVisit = React.createContext(0);

type Scrollable = { scrollTo: (o: { x?: number; y?: number; animated?: boolean }) => void } | null;

/** Scrolls this tab's list back to the top whenever you come back to the tab. */
export function useScrollTopOnVisit(ref: React.RefObject<Scrollable>) {
  const visit = useContext(TabVisit);
  const first = useRef(visit);
  useLayoutEffect(() => {
    if (visit === first.current) return;
    ref.current?.scrollTo({ y: 0, animated: false });
  }, [visit, ref]);
}
