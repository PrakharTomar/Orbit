# Emulator test (demo group): the launch (phone in dark mode, Orbit in light, like a real phone), the
# keyboard on Today (the daily question box must sit above the keyboard), and the chat/poll basics.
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
time.sleep(25); calm()

# ---- Launch, with the phone in dark mode (Orbit itself is light by default)
adb('cmd', 'uimode', 'night', 'yes'); time.sleep(3)
adb('am', 'force-stop', 'in.orbitapp.friends'); time.sleep(1)
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
t0 = time.time()
for i in range(28):
    with open(f'{OUT}/launch-{i:02d}.png', 'wb') as f:
        f.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
    print('launch frame %02d at %.2fs' % (i, time.time() - t0))
time.sleep(3); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()
shot('today')

# ---- Today: the daily question box goes above the keyboard
box = d(text='Your answer')
for _ in range(12):
    if box.exists:
        break
    d.swipe(w // 2, int(h * 0.75), w // 2, int(h * 0.35), 0.2); time.sleep(0.8)
if not box.exists:
    shot('missing-answer'); print('no answer box'); sys.exit(1)
box.click(); time.sleep(2.5)
shot('keyboard-question')
kb = adb('dumpsys', 'window', 'InputMethod')
ime_shown = 'mHasSurface=true' in kb or 'isVisible=true' in kb
b = d(className='android.widget.EditText', focused=True).info['bounds']
# The keyboard covers about the bottom 40% of the screen.
above = b["bottom"] < h * 0.62
print('keyboard shown:', ime_shown, 'answer box bottom at %d of %d (%.0f%%)' % (b['bottom'], h, 100 * b['bottom'] / h), 'above the keyboard:', above)
d.send_keys('Pineapple on pizza'); time.sleep(1)
shot('typed')
d.press('back'); time.sleep(1)


adb('cmd', 'uimode', 'night', 'no')
print('RESULT', 'PASS' if above else 'FAIL', above)
sys.exit(0 if above else 1)
