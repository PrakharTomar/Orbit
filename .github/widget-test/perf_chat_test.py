# Speed test (demo group): the same everyday workload, measured. Reads the test app's hidden JS frame
# meter before and after: reacting to chat messages, swiping through the tabs, scrolling Today.
# Prints how many frames the app's JavaScript dropped (took over 34 ms) and the worst pause.
import os, re, subprocess, sys, time
import uiautomator2 as u2

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
d = u2.connect()
w, h = d.window_size()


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
    d.screenshot(f'{OUT}/missing-{name}.png'); print('Could not find', name); sys.exit(1)


def keyboard_off():
    # A stray reply opens the keyboard, which hides the tab bar: close it.
    for _ in range(2):
        if 'mInputShown=true' in adb('dumpsys', 'input_method'):
            d.press('back'); time.sleep(0.5)
    if bool(d(description='Cancel reply').exists):
        d(description='Cancel reply').click(); time.sleep(0.4)


def meter():
    m = d(textStartsWith='jsframes ')
    t = m.info.get('text', '') if bool(m.exists) else ''
    nums = [int(x) for x in re.findall(r'\d+', t)]
    return nums if len(nums) == 3 else [0, 0, 0]


time.sleep(20); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(8); calm()
adb('dumpsys', 'gfxinfo', 'in.orbitapp.friends', 'reset')
time.sleep(1.2)
before = meter()
start = time.time()

for round_ in range(2):
    # Chat: react to messages (each reaction changes the group's data, like a new message would)
    tap(d(descriptionStartsWith='Chat'), 'chat'); time.sleep(1.5)
    for k in range(6):
        msg = d(textContains='Somebody book') if k % 2 == 0 else d(textContains='Captain duty')
        if not bool(msg.exists):
            continue
        msg[msg.count - 1].long_click(0.6); time.sleep(0.7)
        btn = d(descriptionStartsWith='React ')
        if not bool(btn.exists):
            btn = d(descriptionStartsWith='Remove ')
        if bool(btn.exists):
            btn[k % max(1, min(btn.count, 3))].click()
        else:
            d.press('back')
        time.sleep(0.8)
        keyboard_off()
    keyboard_off()
    # Swipe through all the tabs and back
    tap(d(descriptionStartsWith='Today'), 'today'); time.sleep(1)
    for _ in range(4):
        d.swipe(int(w * 0.85), int(h * 0.2), int(w * 0.15), int(h * 0.2), 0.12); time.sleep(0.7)
    for _ in range(4):
        d.swipe(int(w * 0.15), int(h * 0.2), int(w * 0.85), int(h * 0.2), 0.12); time.sleep(0.7)
    # Scroll Today down and up
    for _ in range(3):
        d.swipe(w // 2, int(h * 0.75), w // 2, int(h * 0.3), 0.15); time.sleep(0.5)
    for _ in range(3):
        d.swipe(w // 2, int(h * 0.3), w // 2, int(h * 0.75), 0.15); time.sleep(0.5)

time.sleep(1.2)
after = meter()
secs = time.time() - start
gfx = adb('dumpsys', 'gfxinfo', 'in.orbitapp.friends')
janky = re.search(r'Janky frames: (\d+) \(([\d.]+)%\)', gfx)
total = re.search(r'Total frames rendered: (\d+)', gfx)
p90 = re.search(r'90th percentile: (\d+)ms', gfx)
frames, long_, worst = after[0] - before[0], after[1] - before[1], after[2]
with open(f'{OUT}/gfxinfo.txt', 'w') as f:
    f.write(gfx)
print(f'workload: {secs:.0f} s')
print(f'JS frames: {frames}, dropped (>34 ms): {long_} ({(100 * long_ / max(frames, 1)):.1f}%), worst pause: {worst} ms')
print(f'screen frames: {total.group(1) if total else "?"}, janky: {janky.group(1) + " (" + janky.group(2) + "%)" if janky else "?"}, 90th percentile: {p90.group(1) if p90 else "?"} ms')
print('RESULT PASS' if frames > 0 else 'RESULT FAIL (no meter)')
sys.exit(0 if frames > 0 else 1)
