# Before a test: make sure the emulator app is running the code being tested. The test app is built once
# and then gets new code as an update on the private "emulator-test" channel (published by the
# test-update job at the same time as the emulator starts). It shows a hidden "bundle-<commit>" label,
# so this keeps opening the app (each launch checks for and downloads the update; the next launch uses
# it) until the label names this commit, then closes it so the test starts fresh.
import os, subprocess, sys, time
import uiautomator2 as u2

want = 'bundle-' + os.environ.get('EXPECTED_SHA', '')
d = u2.connect()


def adb(*args):
    return subprocess.run(['adb', 'shell', *args], capture_output=True, text=True).stdout


def launch():
    adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')


start = time.time()
time.sleep(20)  # let the emulator settle
seen = ''
while time.time() - start < 480:
    launch()
    for _ in range(12):
        time.sleep(2)
        if bool(d(text='Wait').exists):
            d(text='Wait').click()
        marker = d(descriptionStartsWith='bundle-')
        if bool(marker.exists):
            seen = marker.info.get('contentDescription', '')
            break
    if seen == want:
        print('warmup: running', seen, 'after', int(time.time() - start), 's')
        adb('am', 'force-stop', 'in.orbitapp.friends')
        time.sleep(3)
        sys.exit(0)
    print('warmup: running', seen or '(no marker yet)', '- waiting for', want)
    time.sleep(6)  # give the update time to download in the background
    adb('am', 'force-stop', 'in.orbitapp.friends')
    time.sleep(2)

print('warmup: the test update never arrived (is the test-update job green?)')
sys.exit(1)
