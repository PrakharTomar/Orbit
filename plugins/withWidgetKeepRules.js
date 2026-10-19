// The release build shrinks the app's code (R8), and it removed parts of Android's background-work
// library that are only created by name at run time. That broke the home-screen widget: every
// background redraw failed with "Could not create Input Merger", so the widget stayed blank.
// These keep rules stop the shrinker from removing those parts.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

const RULES = `
# Home-screen widget (react-native-android-widget) and the background work that draws it.
-keep class * extends androidx.work.InputMerger { <init>(); }
-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
-keep class androidx.work.** { *; }
-keep class com.reactnativeandroidwidget.** { *; }
`;

module.exports = function withWidgetKeepRules(config) {
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!now.includes('react-native-android-widget')) fs.writeFileSync(file, now + RULES);
      return cfg;
    },
  ]);
};
