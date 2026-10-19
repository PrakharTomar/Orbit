# Emulator test for the home-screen widget: adds it from the launcher's widget list the way a
# person would, then saves screenshots (light and dark) and the screen layout at every step.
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


w, h = d.window_size()
d.press('home'); time.sleep(2); shot('home')

# Long-press an empty spot on the home screen, then open "Widgets".
d.long_click(w * 0.5, h * 0.42, 1.5); time.sleep(2); shot('long-press')
if not d(text='Widgets').exists:
    print('No Widgets button'); sys.exit(1)
d(text='Widgets').click(); time.sleep(3); shot('widget-list')

# Find Orbit in the list (apps are in A–Z order) and open its widgets.
found = False
for _ in range(12):
    if d(text='Orbit').exists:
        found = True
        break
    d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.35, 0.3); time.sleep(1)
if not found:
    shot('no-orbit'); print('Orbit not in the widget list'); sys.exit(1)
d(text='Orbit').click(); time.sleep(2); shot('orbit-open')

# Drag the widget preview onto the home screen.
target = None
for sel in [d(text='Orbit streak'), d(textContains='streak'), d(resourceIdMatches='.*widget_preview.*')]:
    if sel.exists:
        target = sel
        break
if target is None:
    shot('no-preview'); print('No widget preview'); sys.exit(1)
b = target.info['bounds']
x, y = (b['left'] + b['right']) // 2, (b['top'] + b['bottom']) // 2
# The preview image sits above the label; grab a little higher than the text.
if 'text' in str(target.info.get('className', '')).lower() or target.info.get('text'):
    y = max(b['top'] - 60, 0)
subprocess.run(['adb', 'shell', 'input', 'draganddrop', str(x), str(y), str(int(w * 0.5)), str(int(h * 0.3)), '2500'])
time.sleep(4); shot('dropped')
d.press('home'); time.sleep(12); shot('widget-light')

# Dark mode: Android swaps to the dark picture.
adb('cmd', 'uimode', 'night', 'yes'); time.sleep(6); d.press('home'); time.sleep(4); shot('widget-dark')
adb('cmd', 'uimode', 'night', 'no'); time.sleep(6); d.press('home'); time.sleep(3)

# Open Orbit and come back: the app redraws the widget on its own too.
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(15); shot('app-open')
d.press('home'); time.sleep(6); shot('widget-after-app')
print('done')
