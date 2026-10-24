// Whether the phone asks for less motion (Settings → Accessibility → Remove animations). Screens that
// move check this and just appear instead.
import { AccessibilityInfo } from 'react-native';

let calm = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (calm = v))
  .catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (calm = v));

export const reduceMotion = () => calm;
