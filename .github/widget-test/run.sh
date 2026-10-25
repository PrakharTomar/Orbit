#!/usr/bin/env bash
# Runs inside the Android emulator job (see widget-test.yml).
set -x
OUT=widget-test-out
export OUT
mkdir -p $OUT
adb install -r app.apk
sleep 10
# Wait until the app runs the code being tested (it arrives as a test update; see warmup.py).
if ! python3 .github/widget-test/warmup.py 2>&1 | tee $OUT/warmup.txt; then :; fi
if ! grep -q "warmup: running bundle-$EXPECTED_SHA" $OUT/warmup.txt; then
  echo "RESULT FAIL (the app never got the code being tested)" | tee $OUT/output.txt
  echo "test exit 1" > $OUT/result.txt
  adb logcat -d > $OUT/logcat.txt
  grep -iE "update|expo" $OUT/logcat.txt | tail -200 > $OUT/logcat-updates.txt
  exit 0
fi
adb logcat -c
python3 .github/widget-test/${TEST_SCRIPT:-add_widget.py} $OUT 2>&1 | tee $OUT/output.txt; echo "test exit ${PIPESTATUS[0]}" > $OUT/result.txt
adb shell appwidget 2>/dev/null | head -5
adb shell dumpsys appwidget > $OUT/dumpsys-appwidget.txt
adb logcat -d > $OUT/logcat.txt
grep -iE "rnwidget|reactnativeandroidwidget|OrbitWidget|ReactNativeJS|AndroidRuntime|System.err|HeadlessJs|WM-" $OUT/logcat.txt | tail -200 > $OUT/logcat-widget.txt
cat $OUT/result.txt
exit 0
