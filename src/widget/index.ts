// Home-screen widget: only on the Android app (see index.android.ts). Everywhere else these do nothing.
import type { WidgetData } from './data';

export const widgetSupported = false;
export function registerWidget() {}
export async function updateWidget(_d: WidgetData) {}
export async function pinWidget(): Promise<boolean> {
  return false;
}
export async function refreshWidget() {}
