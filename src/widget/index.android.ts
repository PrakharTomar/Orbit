// Home-screen widget on Android. The app saves fresh numbers and redraws the widget whenever they
// change; Android also asks the widget to redraw every 30 minutes (so after midnight it nudges you).
import { registerWidgetTaskHandler, requestPinWidget, requestWidgetUpdate, WidgetTaskHandlerProps } from 'react-native-android-widget';
import { loadWidgetData, saveWidgetData, WidgetData } from './data';
import { orbitWidget, WIDGET_NAME } from './OrbitWidget';

export const widgetSupported = true;

async function handler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== WIDGET_NAME) return;
  if (props.widgetAction === 'WIDGET_DELETED') return;
  props.renderWidget(orbitWidget(await loadWidgetData()));
}

export function registerWidget() {
  registerWidgetTaskHandler(handler);
}

let last = '';
export async function updateWidget(d: WidgetData) {
  const sig = JSON.stringify(d);
  if (sig === last) return;
  last = sig;
  await saveWidgetData(d);
  await requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => orbitWidget(d) }).catch(() => {});
}

export async function pinWidget(): Promise<boolean> {
  return requestPinWidget({ widgetName: WIDGET_NAME }).catch(() => false);
}
