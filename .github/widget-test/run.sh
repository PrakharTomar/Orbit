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
# TEST_SCRIPT can name several tests (space-separated): each runs on a freshly started app, with its
# screenshots in its own folder; output.txt collects every test's result line.
: > $OUT/output.txt
FAILED=0
for SCRIPT in ${TEST_SCRIPT:-add_widget.py}; do
  NAME=${SCRIPT%.py}
  mkdir -p $OUT/$NAME
  adb shell am force-stop in.orbitapp.friends; sleep 2
  python3 .github/widget-test/$SCRIPT $OUT/$NAME 2>&1 | tee $OUT/$NAME/output.txt
  CODE=${PIPESTATUS[0]}
  [ "$CODE" = "0" ] || FAILED=1
  { echo "== $NAME (exit $CODE)"; grep -E "^(ok|FAIL) |RESULT|Could not|redraws|time lost|JS frames|workload|memory end" $OUT/$NAME/output.txt; } >> $OUT/output.txt
done
echo "test exit $FAILED" > $OUT/result.txt
adb shell appwidget 2>/dev/null | head -5
adb shell dumpsys appwidget > $OUT/dumpsys-appwidget.txt
adb logcat -d > $OUT/logcat.txt
grep -iE "rnwidget|reactnativeandroidwidget|OrbitWidget|ReactNativeJS|AndroidRuntime|System.err|HeadlessJs|WM-" $OUT/logcat.txt | tail -200 > $OUT/logcat-widget.txt
cat $OUT/result.txt
exit 0
