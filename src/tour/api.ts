// Whether this person still needs the tour (new people do, once), and marking it seen.
import { isLive } from '../config';
import { db } from '../lib/supabase';

export async function tourNeeded(): Promise<boolean> {
  if (!isLive) return false;
  try {
    const { data, error } = await db().rpc('tour_needed');
    return !error && data === true;
  } catch {
    return false;
  }
}

export function finishTour() {
  if (!isLive) return;
  db()
    .rpc('finish_tour')
    .then(
      () => {},
      () => {}
    );
}
