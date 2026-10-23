# Emulator test (demo group): pin and search in the chat, and everyone's results in a finished group game.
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
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()

# ---- Pin bar and search
tap(d(descriptionStartsWith='Chat'), 'chat'); time.sleep(2)
pin_shown = wait(d(descriptionStartsWith='Pinned message'), 8)
shot('pin-bar')
tap(d(description='Search the chat'), 'search'); time.sleep(1.5)
d(text='Search the chat').set_text('table'); time.sleep(2)
found = wait(d(textContains='Somebody book'), 8)
shot('search')
results = d(textContains='Somebody book')
results[results.count - 1].click(); time.sleep(2)
closed = not d(text='table').exists
print('pin bar:', pin_shown, 'search found:', found, 'search closed on tap:', closed)

# Pin another message with a long press
msg = d(textContains='Somebody book')
msg = msg[msg.count - 1] if msg.count else msg
if msg.exists:
    msg.long_click(0.8); time.sleep(1)
    tap(d(text='📌 Pin'), 'pin'); time.sleep(1.5)
pinned = wait(d(descriptionContains='Pinned message: In! Somebody'), 6)
shot('pinned')
print('pinned by long press:', pinned)
ok1 = bool(pin_shown and found and closed and pinned)

# ---- Everyone's results: start Color Hunt, let Zoya play, end it, look at Zoya's grid
tap(d(description='Play'), 'play'); time.sleep(1.5)
for _ in range(15):
    if d(text='Color Hunt').exists:
        break
    d.swipe(w // 2, int(h * 0.75), w // 2, int(h * 0.35), 0.2); time.sleep(0.6)
# The tile's own "Play now": in the same column, the nearest one below its name.
def play_now_for(name):
    for _ in range(12):
        t = d(text=name)
        if t.exists:
            tb = t.info['bounds']
            col = (tb['left'] + tb['right']) / 2
            best = None
            buttons = d(text='Play now')
            for i in range(buttons.count):
                b = buttons[i].info['bounds']
                if b['top'] > tb['top'] and b['left'] - 40 < col < b['left'] + w * 0.48:
                    if best is None or b['top'] < best[1]:
                        best = (i, b['top'])
            if best and best[1] - tb['top'] < h * 0.3:
                return buttons[best[0]]
        d.swipe(w // 2, int(h * 0.7), w // 2, int(h * 0.55), 0.2); time.sleep(0.6)
    return None

btn = play_now_for('Color Hunt')
if btn is None:
    shot('missing-play-now'); print('no Play now for Color Hunt'); sys.exit(1)
btn.click(); time.sleep(5)
tap(d(text='Start game'), 'start'); time.sleep(3)
tap(d(text='End the game for everyone'), 'end'); time.sleep(3); calm()
has_results = wait(d(textContains='Results'), 10)
shot('results')
tap(d(descriptionStartsWith='Zoya, '), 'zoya'); time.sleep(1.5)
for _ in range(4):
    if d(textContains='What Zoya did').exists:
        break
    d.swipe(w // 2, int(h * 0.75), w // 2, int(h * 0.4), 0.2); time.sleep(0.6)
zoya = wait(d(textContains='What Zoya did'), 6)
d.swipe(w // 2, int(h * 0.75), w // 2, int(h * 0.35), 0.2); time.sleep(1)
shot('zoya-grid')
print('results shown:', has_results, 'zoya’s part shown:', zoya)
ok2 = bool(has_results and zoya)

print('RESULT', 'PASS' if (ok1 and ok2) else 'FAIL', ok1, ok2)
sys.exit(0 if (ok1 and ok2) else 1)
