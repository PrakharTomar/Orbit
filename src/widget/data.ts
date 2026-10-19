// What the home-screen widget shows, saved on the phone so the widget can redraw itself
// (every 30 minutes, and after midnight) without opening the app.
import AsyncStorage from '@react-native-async-storage/async-storage';

export type WidgetData = {
  name: string;
  color: string; // your avatar colour
  streak: number;
  postedDay: string | null; // the last day you posted (YYYY-MM-DD, India time)
  day: string; // the day this was saved
  groupName: string;
  posted: number; // how many in the group posted that day
  members: number;
};

const KEY = 'orbit.widget.v1';

export async function saveWidgetData(d: WidgetData) {
  await AsyncStorage.setItem(KEY, JSON.stringify(d)).catch(() => {});
}

export async function loadWidgetData(): Promise<WidgetData | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as WidgetData) : null;
  } catch {
    return null;
  }
}
