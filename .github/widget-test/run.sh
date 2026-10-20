#!/usr/bin/env bash
# Runs inside the Android emulator job (see widget-test.yml).
set -x
OUT=widget-test-out
mkdir -p $OUT
adb install -r app.apk
sleep 10
adb logcat -c
python3 .github/widget-test/${TEST_SCRIPT:-add_widget.py} $OUT 2>&1 | tee $OUT/output.txt; echo "test exit ${PIPESTATUS[0]}" > $OUT/result.txt
adb shell appwidget 2>/dev/null | head -5
adb shell dumpsys appwidget > $OUT/dumpsys-appwidget.txt
adb logcat -d > $OUT/logcat.txt
grep -iE "rnwidget|reactnativeandroidwidget|OrbitWidget|ReactNativeJS|AndroidRuntime|System.err|HeadlessJs|WM-" $OUT/logcat.txt | tail -200 > $OUT/logcat-widget.txt
cat $OUT/result.txt
exit 0
