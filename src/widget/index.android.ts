// Home-screen widget on Android. Two ways it gets drawn:
//   1. Android asks for it (when it's added, resized, and every 30 minutes) and Orbit draws it in the
//      background from the numbers last saved on the phone.
//   2. The app redraws it whenever you open Orbit or your numbers change, so even phones that block
//      background work (many Xiaomi, Oppo, Vivo and Realme phones do) stay up to date.
import { AppState } from 'react-native';
import { registerWidgetTaskHandler, requestPinWidget, requestWidgetUpdate, WidgetTaskHandlerProps } from 'react-native-android-widget';
import { loadWidgetData, saveWidgetData, WidgetData } from './data';
import { orbitWidget, WIDGET_NAME } from './OrbitWidget';

export const widgetSupported = true;

async function handler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== WIDGET_NAME) return;
  if (props.widgetAction === 'WIDGET_DELETED') return;
  try {
    props.renderWidget(orbitWidget(await loadWidgetData(), props.widgetInfo.width, props.widgetInfo.height));
  } catch (e) {
    console.warn('[OrbitWidget] background draw failed', e);
  }
}

export function registerWidget() {
  registerWidgetTaskHandler(handler);
}

let last = '';
let latest: WidgetData | null = null;

/** Draw every Orbit widget on the home screen with these numbers (or the saved ones). */
async function redraw(d: WidgetData | null) {
  // The emulator test build leaves all drawing to Android's background route, to prove it works.
  if (process.env.EXPO_PUBLIC_WIDGET_DEMO === '1') return;
  try {
    await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: (info) => orbitWidget(d, info.width, info.height) });
  } catch (e) {
    console.warn('[OrbitWidget] draw failed', e);
  }
}

export async function updateWidget(d: WidgetData) {
  latest = d;
  const sig = JSON.stringify(d);
  if (sig === last) return;
  last = sig;
  await saveWidgetData(d);
  await redraw(d);
}

/** Redraw now, e.g. right after the widget is added from inside the app. */
export async function refreshWidget() {
  await redraw(latest ?? (await loadWidgetData()));
}

// Coming back to Orbit redraws the widget too (the day may have changed since it was last drawn).
let watching = false;
function watchForeground() {
  if (watching) return;
  watching = true;
  AppState.addEventListener('change', (s) => {
    if (s === 'active') refreshWidget();
  });
}
watchForeground();

export async function pinWidget(): Promise<boolean> {
  const ok = await requestPinWidget({ widgetName: WIDGET_NAME }).catch(() => false);
  // Android adds the widget a moment after you confirm, so draw it a few times while that happens.
  if (ok) [1500, 4000, 9000].forEach((ms) => setTimeout(refreshWidget, ms));
  return ok;
}

// Only in the emulator test build (never in the real app): ask to add the widget as soon as Orbit opens.
if (process.env.EXPO_PUBLIC_WIDGET_DEMO === '1') {
  setTimeout(() => {
    if (AppState.currentState === 'active') pinWidget();
  }, 6000);
}
