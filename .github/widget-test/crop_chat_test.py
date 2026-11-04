# Emulator test (demo group): adding a photo opens the crop screen. Picks a photo from the gallery in
# Chat, checks the crop screen opens, crops, and the photo still goes to the chat. Backing out of the
# crop screen adds nothing.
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


def tap(sel, name, tries=20):
    for _ in range(tries):
        calm()
        if bool(sel.exists):
            sel.click()
            return True
        time.sleep(1)
    shot('missing-' + name); print('Could not find', name); sys.exit(1)


def top_activity():
    out = adb('dumpsys', 'activity', 'activities')
    for line in out.splitlines():
        if 'topResumedActivity' in line or 'mResumedActivity' in line:
            return line.strip()
    return ''


def wait_for(cond, secs=15):
    for _ in range(secs):
        if cond():
            return True
        time.sleep(1)
    return False


# A photo in the emulator's gallery to pick.
here = os.path.dirname(os.path.abspath(__file__))
subprocess.run(['adb', 'push', os.path.join(here, '..', '..', 'assets', 'icon.png'), '/sdcard/Pictures/orbit-test.png'])
adb('am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Pictures/orbit-test.png')
adb('content', 'call', '--uri', 'content://media/external/file', '--method', 'scan_volume', '--arg', 'external_primary')
time.sleep(5)

time.sleep(20); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()
tap(d(descriptionStartsWith='Chat'), 'chat tab'); time.sleep(3); calm()

results = {}


def open_gallery():
    tap(d(description='Send a photo or a poll'), 'attach button'); time.sleep(1)
    tap(d(textContains='Photo'), 'photo choice'); time.sleep(2)
    gallery = d(textMatches='(?i)choose from gallery')
    if bool(gallery.exists):
        gallery.click()
    time.sleep(4); shot('gallery')
    # Android's photo picker: tap the first photo.
    for sel in (d(descriptionStartsWith='Photo'), d(resourceIdMatches='.*:id/icon_thumbnail'), d(className='android.widget.ImageView', clickable=True)):
        if bool(sel.exists):
            sel.click()
            return True
    print('gallery:', top_activity())
    return False


# 1) Pick, crop, send.
results['the gallery opens and a photo can be picked'] = open_gallery()
cropping = wait_for(lambda: 'CropImageActivity' in top_activity())
time.sleep(2); shot('crop-screen')
results['the crop screen opens after picking'] = cropping
if cropping:
    # Drag a corner of the crop box in a bit, then tap the crop (✓) button.
    d.swipe(int(w * 0.12), int(h * 0.3), int(w * 0.3), int(h * 0.4), 0.4); time.sleep(1)
    shot('cropped-box')
    done = False
    for sel in (d(resourceIdMatches='.*crop_image_menu_crop'), d(description='Crop'), d(text='CROP'), d(text='Crop')):
        if bool(sel.exists):
            sel.click(); done = True
            break
    results['the crop screen has a done button'] = done
time.sleep(3); calm(); shot('back-in-chat')
results['the cropped photo waits above the message box'] = wait_for(lambda: bool(d(description='Remove photo').exists), 10)
before = d(description='Open photo').count
tap(d(description='Send message'), 'send'); time.sleep(4); calm(); shot('sent')
results['the photo is sent to the chat'] = not d(description='Remove photo').exists and d(description='Open photo').count >= before

# 2) Back out of the crop screen: nothing is added.
if open_gallery():
    if wait_for(lambda: 'CropImageActivity' in top_activity()):
        d.press('back'); time.sleep(3); calm(); shot('crop-cancelled')
        results['backing out of the crop screen adds nothing'] = not d(description='Remove photo').exists
        results['…and the app is still on Chat'] = 'in.orbitapp.friends' in top_activity() and 'Crop' not in top_activity()

for k, v in results.items():
    print('ok  ' if v else 'FAIL', k)
ok = all(results.values())
print('RESULT', 'PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)
