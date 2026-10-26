# Emulator test (demo group): swipe left and right between the five tabs; sideways chip rows still
# scroll; swipe-to-reply in the chat still replies; swiping inside the photo viewer doesn't change tabs.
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


def on(tab):
    return bool(d(descriptionStartsWith=tab, selected=True).exists)


w, h = d.window_size()
mid = int(h * 0.2)  # near the top of each tab: titles and cards, no sideways rows


def swipe(direction, y=mid):
    # direction 'left' = finger moves right-to-left (next tab)
    a, b = (int(w * 0.8), int(w * 0.2)) if direction == 'left' else (int(w * 0.2), int(w * 0.8))
    d.swipe(a, y, b, y, 0.15)
    time.sleep(1.2)


time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()

results = {}
results['starts on Today'] = on('Today')
time.sleep(2); calm(); time.sleep(1); calm()  # the emulator's launcher sometimes hangs; its dialog would swallow the swipes

# Hold a drag halfway: half of Today and half of Chat should show (the strip follows the finger).
d.touch.down(int(w * 0.85), mid)
for k in range(1, 13):
    d.touch.move(int(w * 0.85) - int(w * 0.035) * k, mid)
    time.sleep(0.03)
time.sleep(0.4)
shot('mid-drag')
results['mid-drag shows both tabs'] = bool(d(textContains='Your tile').exists or d(textContains='in orbit today').exists) and bool(d(textContains='Message The Gang').exists)
d.touch.up(int(w * 0.85) - int(w * 0.035) * 12, mid)
time.sleep(1.2)
results['let go past halfway -> Chat'] = on('Chat')
shot('after-mid-drag')
swipe('right')
results['swipe right -> back to Today'] = on('Today')
order = ['Chat', 'Plans', 'Play', 'Us']
ok = True
for t in order:
    swipe('left')
    good = on(t)
    results[f'swipe left -> {t}'] = good
    shot('left-' + t)
swipe('left')
results['swipe left on Us stays on Us'] = on('Us')
for t in ['Play', 'Plans']:
    swipe('right')
    results[f'swipe right -> {t}'] = on(t)
shot('back-on-plans')

# A sideways chip row on Plans (the free-time days) scrolls without changing tab.
row = d(textContains='Lunch')
if bool(row.exists):
    b = row.info['bounds']
    y = (b['top'] + b['bottom']) // 2
    d.swipe(int(w * 0.85), y, int(w * 0.3), y, 0.4)
    time.sleep(1.2)
    results['sideways row on Plans keeps Plans'] = on('Plans')
    shot('row-swipe')

# Chat: swipe right on a message replies (and stays on Chat).
tap(d(descriptionStartsWith='Chat'), 'chat'); time.sleep(2)
msg = d(textContains='Somebody book')
if bool(msg.exists):
    mb = msg[msg.count - 1].info['bounds']
    y = (mb['top'] + mb['bottom']) // 2
    d.swipe(int(w * 0.25), y, int(w * 0.75), y, 0.35)
    time.sleep(1.2)
    results['swipe right on a message replies'] = bool(d(description='Cancel reply').exists)
    # (the reply opens the keyboard, which covers the tab bar: the chat's message box shows we're on Chat)
    results['and stays on Chat'] = on('Chat') or bool(d(textContains='Message The Gang').exists)
    shot('reply')
    d.press('back')  # close the keyboard the reply opened (it covers the tab bar)
    time.sleep(1)

# Today: open a photo and swipe inside the viewer; the viewer stays and so does Today.
tap(d(descriptionStartsWith='Today'), 'today'); time.sleep(2)
for _ in range(6):
    if bool(d(descriptionStartsWith='Open ').exists):
        break
    d.swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.35), 0.25); time.sleep(0.8)
tile = d(descriptionStartsWith='Open ')
if bool(tile.exists):
    tile.click(); time.sleep(2)
    shot('viewer')
    swipe('left', int(h * 0.5))
    results['viewer still open after a swipe'] = bool(d(text='Close').exists)
    tap(d(text='Close'), 'close'); time.sleep(1)
    results['still on Today'] = on('Today')
else:
    shot('no-photo-tile')
    results['found a photo to open'] = False

for k, v in results.items():
    print(('ok   ' if v else 'FAIL ') + k)
passed = all(results.values())
print('RESULT', 'PASS' if passed else 'FAIL')
sys.exit(0 if passed else 1)
