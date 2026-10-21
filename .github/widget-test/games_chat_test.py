# Emulator test for live rounds and chat media (demo group): start Color Hunt, add a photo from the
# phone's gallery, tap "I'm done" so the grid is posted to chat as one picture; then send a photo and a
# voice note in chat.
import os, subprocess, sys, time
import uiautomator2 as u2

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
d = u2.connect()
step = [0]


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
        if d(text='Wait').exists:
            d(text='Wait').click(); time.sleep(2)


def tap(sel, name, tries=20):
    for _ in range(tries):
        calm()
        if sel.exists:
            sel.click()
            return True
        time.sleep(1)
    shot('missing-' + name); print('Could not find', name); sys.exit(1)


def pick_gallery_photo():
    # Android's photo picker: tap the first photo in the grid.
    for _ in range(15):
        calm()
        if d(text='No photos or videos').exists:
            time.sleep(1); continue
        for sel in [d(descriptionContains='Photo taken'), d(descriptionStartsWith='Photo'), d(resourceIdMatches='.*icon_thumbnail.*')]:
            if sel.exists:
                sel.click(); time.sleep(2)
                if d(text='Add').exists: d(text='Add').click(); time.sleep(1)
                return True
        time.sleep(1)
    shot('no-picker-photo'); print('No photo in picker'); return False


# Put a few photos on the phone for the picker.
for i, name in enumerate(['chai.jpg', 'cricket.jpg', 'laptop.jpg']):
    r = subprocess.run(['adb', 'push', f'assets/samples/{name}', f'/sdcard/DCIM/Camera/orbit{i}.jpg'], capture_output=True, text=True)
    print('pushed', name, r.returncode, r.stderr.strip()[:80])
# Ask Android to index the new photos (the old scan broadcast is ignored on recent versions).
print(adb('content', 'call', '--method', 'scan_volume', '--uri', 'content://media', '--arg', 'external_primary'))
time.sleep(5)
print('photos indexed:', adb('content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_display_name').count('orbit'))

w, h = d.window_size()
time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4)

# ---- Live round: Color Hunt
tap(d(text='Play'), 'play-tab'); time.sleep(2)
for _ in range(8):
    if d(text='Play now').exists: break
    d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.3, 0.2); time.sleep(1)
tap(d(text='Play now'), 'play-now'); time.sleep(4); calm(); shot('lobby')
tap(d(text='Start game'), 'start-game'); time.sleep(2); shot('playing')
tap(d(description='Square 1'), 'square-1'); time.sleep(3); calm(); shot('picker')
ok = pick_gallery_photo(); time.sleep(4); calm(); shot('filled')
print('photo added to grid:', ok)
d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.3, 0.2); time.sleep(1)
tap(d(text='I’m done'), 'im-done'); time.sleep(8); calm(); shot('done')
print('round over:', d(text='Game over').exists)
tap(d(text='Close'), 'close'); time.sleep(2)
tap(d(text='Chat'), 'chat-tab'); time.sleep(3)
d.swipe(w * 0.5, h * 0.3, w * 0.5, h * 0.8, 0.1); time.sleep(0.5)
d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.2, 0.1); time.sleep(0.5)
d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.2, 0.1); time.sleep(2); shot('chat-grid')
print('grid posted in chat:', d(textContains='Color Hunt:').exists, '| photo bubble:', d(description='Open photo').exists)

# ---- Chat photo
tap(d(description='Send a photo'), 'attach'); time.sleep(3); calm()
pick_gallery_photo(); time.sleep(3); calm(); shot('photo-ready')
bar = d(className='android.widget.EditText')
if bar.exists:
    bar.set_text('Chai break'); time.sleep(1)
tap(d(description='Send message'), 'send-photo'); time.sleep(3); shot('photo-sent')
print('chat photo with caption:', d(text='Chai break').exists)
if d(description='Open photo').exists:
    d(description='Open photo').click(); time.sleep(2); shot('viewer')
    print('viewer save/share:', d(text='Save / share').exists)
    d.press('back'); time.sleep(1)

# ---- Chat voice note
tap(d(description='Record a voice note'), 'mic'); time.sleep(2); calm(); shot('recorder')
# Start recording (allow the microphone if asked), talk for a moment, stop, send.
for label in ['Record', 'Start recording', 'Tap to record']:
    if d(textContains=label).exists or d(descriptionContains=label).exists:
        (d(textContains=label) if d(textContains=label).exists else d(descriptionContains=label)).click(); break
time.sleep(2)
for allow in ['While using the app', 'Only this time', 'Allow']:
    if d(text=allow).exists:
        d(text=allow).click(); time.sleep(2); break
shot('recording')
for label in ['Stop', 'Done']:
    if d(textContains=label).exists or d(descriptionContains=label).exists:
        time.sleep(3)
        (d(textContains=label) if d(textContains=label).exists else d(descriptionContains=label)).click(); break
time.sleep(2); shot('review')
if d(text='Send voice note').exists:
    d(text='Send voice note').click(); time.sleep(3)
shot('voice-sent')
print('voice note in chat:', d(descriptionContains='Play voice note').exists)
print('done')
