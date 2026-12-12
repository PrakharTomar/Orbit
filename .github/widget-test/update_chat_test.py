# Emulator test for the launch APK (1.4.0), on the demo group, with a pretend newer version
# (EXPO_PUBLIC_FAKE_APK): the "New Orbit app" card shows, Update now downloads with progress and hands
# the file to Android's installer (allowing "install unknown apps" the first time). Then the crop
# screen's button says Save, and the add-a-photo box says so.
import os, subprocess, sys, time
import uiautomator2 as u2

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
d = u2.connect()
step = [0]
w, h = d.window_size()


def shot(name):
    step[0] += 1
    base = f'{OUT}/{step[0]:02d}-{name}'
    d.screenshot(base + '.png')
    with open(base + '.xml', 'w') as f:
        f.write(d.dump_hierarchy())


def adb(*args):
    return subprocess.run(['adb', 'shell', *args], capture_output=True, text=True).stdout


def calm():
    for _ in range(3):
        if bool(d(text='Wait').exists):
            d(text='Wait').click(); time.sleep(2)
    # The test build also asks to add the widget whenever it opens; not needed here.
    for t in ('Cancel', 'CANCEL'):
        if bool(d(text=t).exists) and bool(d(textContains='widget').exists):
            d(text=t).click(); time.sleep(1)


def top():
    for line in adb('dumpsys', 'activity', 'activities').splitlines():
        if 'topResumedActivity' in line or 'mResumedActivity' in line:
            return line.strip()
    return ''


def wait_for(cond, secs=15):
    for _ in range(secs):
        if cond():
            return True
        time.sleep(1)
    return False


def tap(sel, name, tries=20):
    for _ in range(tries):
        calm()
        if bool(sel.exists):
            sel.click()
            return True
        time.sleep(1)
    shot('missing-' + name); print('Could not find', name); sys.exit(1)


results = {}
# A photo in the gallery for the crop check.
here = os.path.dirname(os.path.abspath(__file__))
subprocess.run(['adb', 'push', os.path.join(here, '..', '..', 'assets', 'icon.png'), '/sdcard/Pictures/orbit-test.png'])
adb('am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Pictures/orbit-test.png')
adb('content', 'call', '--uri', 'content://media/external/file', '--method', 'scan_volume', '--arg', 'external_primary')

time.sleep(15); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
print('app version:', adb('dumpsys', 'package', 'in.orbitapp.friends').split('versionName=')[1].split()[0] if 'versionName=' in adb('dumpsys', 'package', 'in.orbitapp.friends') else '?')

# 1) The new-version card.
card = wait_for(lambda: bool(d(textContains='New Orbit app').exists), 30)
shot('update-card')
results['the new-version card shows'] = card
results['it says groups and chats stay'] = bool(d(textContains='groups and chats stay').exists)
if card:
    tap(d(text='Update now'), 'update now')
    seen_progress = wait_for(lambda: bool(d(textContains='Downloading').exists), 10)
    time.sleep(2); shot('downloading')
    results['it shows download progress'] = seen_progress
    # Up to ~2 minutes for 42 MB.
    handed = wait_for(lambda: 'packageinstaller' in top() or 'settings' in top().lower(), 150)
    time.sleep(2); shot('android-takes-over'); print('after download:', top())
    if 'settings' in top().lower():
        # First time: Android asks to allow Orbit to install apps.
        for sel in (d(textContains='Allow from this source'), d(className='android.widget.Switch')):
            if bool(sel.exists):
                sel.click(); time.sleep(2); break
        shot('allowed'); d.press('back')
        handed = wait_for(lambda: 'packageinstaller' in top(), 15)
    time.sleep(2); shot('installer'); print('installer:', top())
    results['Android’s installer opens with the download'] = handed and 'packageinstaller' in top()
    # Leave the installer without installing (the pretend file isn't a real update).
    for t in ('Cancel', 'CANCEL', 'Done', 'DONE', 'OK'):
        if bool(d(text=t).exists):
            d(text=t).click(); break
    time.sleep(3); calm(); shot('back-in-orbit')
    results['back in Orbit afterwards'] = 'in.orbitapp.friends' in top()
    if bool(d(text='Later').exists):
        d(text='Later').click(); time.sleep(1)

# 2) The crop screen's button says Save.
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(5); calm()
for _ in range(3):  # the tour may start for the demo group: skip it
    if bool(d(textMatches='(?i)skip.*').exists):
        d(textMatches='(?i)skip.*').click(); time.sleep(2)
tap(d(descriptionStartsWith='Chat'), 'chat tab'); time.sleep(3); calm()
tap(d(description='Send a photo or a poll'), 'attach button'); time.sleep(1)
tap(d(textContains='Photo'), 'photo choice'); time.sleep(2)
shot('add-a-photo')
results['the add-a-photo box says tap Save'] = bool(d(textContains='Tap Save when it looks right').exists)
g = d(textMatches='(?i)choose from gallery')
if bool(g.exists):
    g.click()
time.sleep(4)
for sel in (d(descriptionStartsWith='Photo'), d(resourceIdMatches='.*:id/icon_thumbnail')):
    if bool(sel.exists):
        sel.click(); break
cropping = wait_for(lambda: 'CropImageActivity' in top(), 15)
time.sleep(2); shot('crop-screen')
results['the crop screen opens'] = cropping
results['its button says Save'] = bool(d(textMatches='(?i)^save$').exists) and not d(textMatches='(?i)^crop$').exists
if bool(d(textMatches='(?i)^save$').exists):
    d(textMatches='(?i)^save$').click(); time.sleep(3)
results['the photo comes back to the chat'] = wait_for(lambda: bool(d(description='Remove photo').exists), 10)
shot('after-save')

for k, v in results.items():
    print('ok  ' if v else 'FAIL', k)
ok = all(results.values())
print('RESULT', 'PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)
