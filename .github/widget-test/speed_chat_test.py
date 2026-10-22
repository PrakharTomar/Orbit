# Emulator test (demo group): how fast the chat opens, sending a voice note uploaded from the phone's files,
# recording one with the mic, and a party game with an automatic word (Fastest Finger).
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

# A 4-second audio clip in the phone's Downloads, for the upload test.
print(subprocess.run(['adb', 'push', '.github/widget-test/tone.m4a', '/sdcard/Download/orbit-tone.m4a'], capture_output=True, text=True).returncode)
print(adb('content', 'call', '--method', 'scan_volume', '--uri', 'content://media', '--arg', 'external_primary'))

time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4)

# ---- How fast the chat opens (first time, then again after another tab)
t0 = time.time(); tap(d(text='Chat'), 'chat'); ok = wait(d(className='android.widget.EditText')); print('chat open (first time): %.2fs' % (time.time() - t0), ok)
tap(d(text='Play'), 'play'); time.sleep(2)
t0 = time.time(); tap(d(text='Chat'), 'chat2'); ok = wait(d(className='android.widget.EditText')); print('chat open (again): %.2fs' % (time.time() - t0), ok)
shot('chat')

# ---- Upload a recording
tap(d(description='Record a voice note'), 'mic'); time.sleep(2)
shot('recorder')
tap(d(textContains='upload a recording'), 'upload'); time.sleep(4); calm(); shot('picker')
picked = False
if wait(d(textContains='orbit-tone'), 8):
    d(textContains='orbit-tone').click(); picked = True
else:
    if d(description='Show roots').exists:
        d(description='Show roots').click(); time.sleep(2)
    shot('roots')
    for label in ['Downloads', 'Download']:
        if d(text=label).exists:
            d(text=label).click(); time.sleep(3); break
    if wait(d(textContains='orbit-tone'), 8):
        d(textContains='orbit-tone').click(); picked = True
    elif d(description='Search').exists:
        d(description='Search').click(); time.sleep(1)
        d.send_keys('orbit-tone'); d.press('enter'); time.sleep(3)
        if wait(d(textContains='orbit-tone'), 8):
            d(textContains='orbit-tone').click(); picked = True
print('picked the clip:', picked)
time.sleep(4); shot('upload-review')
print('review shows the clip:', d(textContains='Your clip').exists, '| problem:', [e.info['text'] for e in d(textContains='Couldn')] if d(textContains='Couldn').exists else None)
if d(text='Send voice note').exists:
    d(text='Send voice note').click(); time.sleep(4)
shot('upload-sent')
print('voice notes in chat:', d(descriptionContains='voice note').count)

# ---- Record one with the mic
if not d(description='Start recording').exists:
    tap(d(description='Record a voice note'), 'mic2'); time.sleep(2)
tap(d(description='Start recording'), 'record'); time.sleep(2)
for allow in ['While using the app', 'Only this time', 'Allow']:
    if d(text=allow).exists:
        d(text=allow).click(); time.sleep(2)
        tap(d(description='Start recording'), 'record-again')
        break
time.sleep(3)
tap(d(description='Stop recording'), 'stop'); time.sleep(2); shot('rec-review')
print('recorded clip ready:', d(textContains='Your clip').exists)
if d(text='Send voice note').exists:
    d(text='Send voice note').click(); time.sleep(4)
shot('rec-sent')
print('voice notes in chat now:', d(descriptionContains='voice note').count)
print('done')
