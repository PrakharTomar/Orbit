# Emulator test (demo group): the weekly collage is made on the phone and posted to the chat, and a chat
# photo can be saved straight into the phone's Pictures folder (first time: pick the folder once).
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


def wait(sel, secs=20):
    for _ in range(secs * 4):
        if sel.exists:
            return True
        time.sleep(0.25)
    return False


w, h = d.window_size()


def saved_files():
    return sorted(x for x in adb('ls', '/sdcard/Pictures').split() if x.startswith('Orbit-'))


time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in')

# ---- The collage: made a few seconds after the app is ready, then posted to the chat
time.sleep(20)
tap(d(text='Chat'), 'chat')
found = False
for _ in range(12):
    if d(descriptionContains='latest').exists:
        d(descriptionContains='latest').click(); time.sleep(1.5)
    else:
        d.swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.3), 0.2); time.sleep(1)
    if d(textContains='Last week in Orbit').exists:
        found = True; break
    time.sleep(4)
print('collage posted to chat:', found)
shot('chat-collage')
if not found:
    sys.exit(1)

# Open it: the photo sits just above its caption.
cap = d(textContains='Last week in Orbit').info['bounds']
d.click((cap['left'] + cap['right']) // 2, cap['top'] - 120)
time.sleep(2); shot('viewer')

# ---- Save it (first time: pick the folder)
before = saved_files()
tap(d(textContains='Save'), 'save')
if wait(d(textMatches='(?i)pick folder'), 8):
    shot('ask-folder')
    d(textMatches='(?i)pick folder').click(); time.sleep(4); shot('picker')
    if not d(textMatches='(?i)use this folder').exists:
        # Not opened in Pictures: go there.
        if d(description='Show roots').exists:
            d(description='Show roots').click(); time.sleep(2)
        for label in ['Android SDK built for x86_64', 'sdk_gphone64_x86_64', 'sdk_gphone_x86_64', 'Internal storage']:
            if d(textContains=label).exists:
                d(textContains=label).click(); time.sleep(2); break
        if d(text='Pictures').exists:
            d(text='Pictures').click(); time.sleep(2)
        shot('picker-pictures')
    tap(d(textMatches='(?i)use this folder'), 'use-folder'); time.sleep(2)
    shot('allow')
    if wait(d(textMatches='(?i)allow'), 6):
        d(textMatches='(?i)^allow$').click()
print('saved shown:', wait(d(textContains='Saved'), 15))
shot('saved')
time.sleep(1)
after = saved_files()
print('files before:', before, 'after:', after)
ok1 = len(after) == len(before) + 1

# ---- A second save goes straight in (no picker)
time.sleep(3)
tap(d(textContains='Save'), 'save-again'); time.sleep(4)
asked = d(textMatches='(?i)pick folder').exists
after2 = saved_files()
print('second save asked for a folder again:', asked, 'files:', after2)
ok2 = not asked and len(after2) == len(after) + 1
shot('saved-again')

for f in after2[-1:]:
    subprocess.run(['adb', 'pull', f'/sdcard/Pictures/{f}', f'{OUT}/saved-collage.jpg'])
print('size:', os.path.getsize(f'{OUT}/saved-collage.jpg') if os.path.exists(f'{OUT}/saved-collage.jpg') else 0)
print('RESULT', 'PASS' if (ok1 and ok2) else 'FAIL')
sys.exit(0 if (ok1 and ok2) else 1)
