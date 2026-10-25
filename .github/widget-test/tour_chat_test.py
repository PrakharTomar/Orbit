# Emulator test (demo group): open Settings, start the app tour, and step through all of it, saving a
# screenshot of every step so the spotlight's position can be checked on a real Android screen.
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


time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()
# Swipe around first (like a real person): the tabs move on the phone's animation thread, which used to
# throw the spotlight off for things inside a tab.
w, h = d.window_size()
for dx in [(0.85, 0.15), (0.85, 0.15), (0.15, 0.85), (0.15, 0.85)]:
    d.swipe(int(w * dx[0]), int(h * 0.2), int(w * dx[1]), int(h * 0.2), 0.15); time.sleep(1.2); calm()
time.sleep(2)
tap(d(description='Settings'), 'settings'); time.sleep(2)
tap(d(text='Watch the app tour'), 'tour'); time.sleep(3)

labels = []
for i in range(32):
    calm()
    btn = None
    for t in ['Show me around', 'Next', 'Let’s go!']:
        if bool(d(text=t).exists):
            btn = t
            break
    if btn is None:
        time.sleep(1.5)
        for t in ['Show me around', 'Next', 'Let’s go!']:
            if bool(d(text=t).exists):
                btn = t
                break
    if btn is None:
        break
    shot(f'step{i:02d}')
    labels.append(btn)
    d(text=btn).click()
    time.sleep(2.6)
    if btn == 'Let’s go!':
        time.sleep(1)
        shot('after')
        break

done = len(labels) >= 20 and labels[-1] == 'Let’s go!'
back_today = bool(d(textContains='Your tile').exists) or bool(d(textContains='in orbit today').exists)
print('steps seen:', len(labels), 'finished:', done, 'back on Today:', back_today)
print('RESULT', 'PASS' if (done and back_today) else 'FAIL')
sys.exit(0 if (done and back_today) else 1)
