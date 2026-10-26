# Speed test (demo group): the same everyday workload, measured. Reads the test app's hidden JS frame
# meter before and after: voting on a chat poll, swiping through the tabs, scrolling Today.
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
    for k in range(tries):
        calm()
        if k == 3:
            keyboard_off()  # an open keyboard can cover the tab bar
        if bool(sel.exists):
            sel.click()
            return True
        time.sleep(1)
    d.screenshot(f'{OUT}/missing-{name}.png'); print('Could not find', name); sys.exit(1)


def keyboard_off():
    # A stray reply opens the keyboard, which hides the tab bar: close it.
    out = adb('dumpsys', 'input_method')
    if 'mInputShown=true' in out or 'isInputViewShown=true' in out or 'mIsInputViewShown=true' in out:
        d.press('back'); time.sleep(0.5)
    if bool(d(description='Cancel reply').exists):
        d(description='Cancel reply').click(); time.sleep(0.4)


def mem(label):
    calm()
    out = adb('dumpsys', 'meminfo', 'in.orbitapp.friends')
    vals = {}
    for key in ['Java Heap', 'Native Heap', 'Graphics', 'TOTAL PSS', 'TOTAL RSS']:
        m = re.search(key + r':\s+(\d+)', out)
        vals[key] = int(m.group(1)) // 1024 if m else -1
    line = f'memory {label}: ' + ', '.join(f'{k} {v} MB' for k, v in vals.items())
    print(line, flush=True)
    return vals


def meter():
    calm()
    m = d(textStartsWith='jsframes ')
    t = m.info.get('text', '') if bool(m.exists) else ''
    nums = [int(x) for x in re.findall(r'\d+', t)]
    return nums[:4] if len(nums) >= 4 else (nums + [0, 0, 0, 0])[:4]


time.sleep(20); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(8); calm()
adb('dumpsys', 'gfxinfo', 'in.orbitapp.friends', 'reset')
time.sleep(1.2)
before = meter()
start = time.time()
mem('start')

for round_ in range(2):
    # Chat: vote on the demo poll, changing the vote back and forth (each vote changes the group's data,
    # like a new message would). Plain taps: no long-presses, no keyboard.
    tap(d(descriptionStartsWith='Chat'), 'chat'); time.sleep(1.5)
    for _ in range(8):
        if bool(d(textStartsWith='Chaat').exists):
            break
        d.swipe(w // 2, int(h * 0.35), w // 2, int(h * 0.7), 0.2); time.sleep(0.6)
    for k in range(8):
        opt = d(textStartsWith='Chaat') if k % 2 == 0 else d(textStartsWith='Biryani')
        if bool(opt.exists):
            opt.click()
        time.sleep(0.7)
    keyboard_off()
    mem(f'round {round_ + 1} after chat votes')
    calm()
    # Swipe through all the tabs and back
    tap(d(descriptionStartsWith='Today'), 'today'); time.sleep(1)
    for _ in range(4):
        d.swipe(int(w * 0.85), int(h * 0.2), int(w * 0.15), int(h * 0.2), 0.12); time.sleep(0.7)
    for _ in range(4):
        d.swipe(int(w * 0.15), int(h * 0.2), int(w * 0.85), int(h * 0.2), 0.12); time.sleep(0.7)
    mem(f'round {round_ + 1} after tab swipes')
    calm()
    # Scroll Today down and up
    for _ in range(3):
        d.swipe(w // 2, int(h * 0.75), w // 2, int(h * 0.3), 0.15); time.sleep(0.5)
    for _ in range(3):
        d.swipe(w // 2, int(h * 0.3), w // 2, int(h * 0.75), 0.15); time.sleep(0.5)
    mem(f'round {round_ + 1} after swipes and scrolling')

time.sleep(1.2)
mem('end')
after = meter()
if after == [0, 0, 0, 0]:
    d.screenshot(f'{OUT}/end.png')
secs = time.time() - start
gfx = adb('dumpsys', 'gfxinfo', 'in.orbitapp.friends')
janky = re.search(r'Janky frames: (\d+) \(([\d.]+)%\)', gfx)
total = re.search(r'Total frames rendered: (\d+)', gfx)
p90 = re.search(r'90th percentile: (\d+)ms', gfx)
frames, long_, worst = after[0] - before[0], after[1] - before[1], after[2]
print(f'screen redraws (parts reading the app data) during the workload: {after[3] - before[3]}')
with open(f'{OUT}/gfxinfo.txt', 'w') as f:
    f.write(gfx)
sl = d(textStartsWith='slow')
print('time lost to slow frames, by what the app was doing (ms):', sl.info.get('text', '') if bool(sl.exists) else '?')
print(f'workload: {secs:.0f} s')
print(f'JS frames: {frames}, dropped (>34 ms): {long_} ({(100 * long_ / max(frames, 1)):.1f}%), worst pause: {worst} ms')
print(f'screen frames: {total.group(1) if total else "?"}, janky: {janky.group(1) + " (" + janky.group(2) + "%)" if janky else "?"}, 90th percentile: {p90.group(1) if p90 else "?"} ms')
print('RESULT PASS' if frames > 0 else 'RESULT FAIL (no meter)')
sys.exit(0 if frames > 0 else 1)
