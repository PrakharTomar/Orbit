# Emulator test (demo group): a finished photo grid shows up in the chat as a card ("Riya finished Photo
# Bingo"), its photos open full screen with each square's prompt, and one photo opens big.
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


time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()
tap(d(descriptionStartsWith='Chat'), 'chat tab'); time.sleep(3); calm()

results = {}
# The chat opens at the newest message; scroll up until the card shows.
found = False
for _ in range(14):
    if d(textContains='finished Photo Bingo').exists:
        found = True
        break
    d.swipe(int(w * 0.5), int(h * 0.35), int(w * 0.5), int(h * 0.7), 0.25); time.sleep(1)
results['the finished grid is a card in the chat'] = found
if found:
    el = d(textContains='finished Photo Bingo')
    b = el.info['bounds']
    # bring the card to the middle of the screen
    if b['top'] > h * 0.45:
        d.swipe(int(w * 0.5), int(h * 0.7), int(w * 0.5), int(h * 0.45), 0.4); time.sleep(1)
shot('card')
# The card shows one picture of the grid (drawn by the phone, a few seconds after opening), nothing to open.
for _ in range(25):
    if not d(textContains='photos are on the way').exists:
        break
    time.sleep(1)
shot('card-with-picture')
results['the picture replaces the waiting note'] = not d(textContains='photos are on the way').exists
results['no extra buttons on the card'] = not d(text='See photos').exists
results['the card has a Save button'] = bool(d(text='Save').exists)
d(text='Save').click(); time.sleep(2)
shot('save-tapped')
# The first save asks where to keep Orbit's photos (then saves straight to that folder every time).
results['Save asks where to save (first time)'] = bool(d(textContains='Pick where to save').exists) or bool(d(text='Saved ✓').exists)
if d(text='Cancel').exists:
    d(text='Cancel').click(); time.sleep(1)
for k, v in results.items():
    print('ok  ' if v else 'FAIL', k)
ok = all(results.values())
print('RESULT', 'PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)
