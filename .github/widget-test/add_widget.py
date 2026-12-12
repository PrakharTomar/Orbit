# Emulator test for the home-screen widget. The test build asks to add the widget when it opens
# (the same request as Us → "Add to home screen"); this confirms Android's dialog, then saves
# screenshots (light and dark) and the screen layout at every step.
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


d.press('home'); time.sleep(20); shot('home')
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
added = False
for _ in range(30):
    time.sleep(1)
    for label in ['Add automatically', 'ADD AUTOMATICALLY', 'Add to home screen', 'Add']:
        b = d(text=label, clickable=True) if label == 'Add' else d(text=label)
        if b.exists:
            shot('pin-dialog')
            b.click()
            added = True
            break
    if added:
        break
if not added:
    shot('no-dialog'); print('No add-widget dialog'); sys.exit(1)
time.sleep(5); d.press('home'); time.sleep(15); shot('widget-light')


def home_with_widget():
    # Home jumps to the first page; the widget may have been placed on the next one.
    d.press('home'); time.sleep(3)
    for _ in range(2):
        if d(descriptionContains='Orbit:').exists:
            return
        w, h = d.window_size(); d.swipe(int(w * 0.85), int(h * 0.5), int(w * 0.15), int(h * 0.5), 0.2); time.sleep(2)


# Close Orbit completely: from here on only the background route can draw the widget.
adb('am', 'force-stop', 'in.orbitapp.friends'); time.sleep(3)
adb('cmd', 'uimode', 'night', 'yes'); time.sleep(15); home_with_widget(); time.sleep(3); shot('widget-dark')
adb('cmd', 'uimode', 'night', 'no'); time.sleep(15); home_with_widget(); time.sleep(3); shot('widget-light-again')
print('widget visible after app closed:', bool(d(descriptionContains='Orbit:').exists))
if d(descriptionContains='Orbit:').exists:
    b = d(descriptionContains='Orbit:').info['bounds']; dens = int(adb('wm', 'density').split()[-1]) / 160
    print('widget size: %d x %d dp' % ((b['right'] - b['left']) / dens, (b['bottom'] - b['top']) / dens))
print('done')
