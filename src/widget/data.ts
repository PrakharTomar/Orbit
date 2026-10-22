// What the home-screen widget shows, saved on the phone so the widget can redraw itself
// (every 30 minutes, and after midnight) without opening the app.
import AsyncStorage from '@react-native-async-storage/async-storage';

export type WidgetData = {
  name: string;
  color: string; // your avatar colour
  streak: number;
  postedDay: string | null; // the last day you did any of the day's 3 things (YYYY-MM-DD, India time)
  photoToday?: boolean; // whether that included posting your photo today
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
    if (raw) return JSON.parse(raw) as WidgetData;
    // Only in the emulator test build (never in the real app): a sample streak to draw.
    if (process.env.EXPO_PUBLIC_WIDGET_DEMO === '1') return demoData();
    return null;
  } catch {
    return null;
  }
}

function demoData(): WidgetData {
  const yesterday = new Date(Date.now() + 5.5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  return { name: 'Prakhar', color: '#FF5FA2', streak: 4, postedDay: yesterday, day: today, groupName: 'The Gang', posted: 3, members: 6 };
}
