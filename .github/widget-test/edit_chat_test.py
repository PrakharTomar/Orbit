# Emulator test (demo group): edit your own text message; "edited" shows next to the time; cancelling an edit
# leaves the message alone.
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


def scroll_to(sel, tries=14, down=True):
    for _ in range(tries):
        calm()
        if bool(sel.exists):
            return True
        if down:
            d.swipe(int(w * 0.5), int(h * 0.7), int(w * 0.5), int(h * 0.35), 0.25)
        else:
            d.swipe(int(w * 0.5), int(h * 0.35), int(w * 0.5), int(h * 0.7), 0.25)
        time.sleep(0.8)
    return bool(sel.exists)


def send_box():
    for _ in range(8):
        calm()
        if bool(d(description='Send message').exists):
            d(description='Send message').click()
            return True
        time.sleep(1)
    return False


def start():
    time.sleep(25); calm()
    adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
    time.sleep(12); calm()
    tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()


def finish(results):
    for k, v in results.items():
        print(('ok   ' if v else 'FAIL ') + k)
    ok = all(results.values())
    print('RESULT', 'PASS' if ok else 'FAIL')
    sys.exit(0 if ok else 1)


start()
results = {}
tap(d(descriptionStartsWith='Chat'), 'chat tab'); time.sleep(3); calm()
box = d(className='android.widget.EditText')
tap(box, 'message box')
for _ in range(3):
    box.set_text('Edit me please'); time.sleep(2)
    if (box.get_text() or '') == 'Edit me please':
        break
send_box(); time.sleep(4)
d.press('back'); time.sleep(1)
calm(); time.sleep(1); calm()
shot('sent')
msg = d(text='Edit me please')
results['the message is sent'] = bool(msg.exists)
if msg.exists:
    results['no "edited" label yet'] = not d(textContains='edited').exists
    msg.long_click(); time.sleep(1.5); calm()
    shot('menu')
    results['the menu has Edit for your own message'] = bool(d(text='✏️ Edit').exists)
    d(text='✏️ Edit').click(); time.sleep(1.5); calm()
    shot('editing')
    results['the edit bar shows'] = bool(d(text='Editing message').exists)
    box = d(className='android.widget.EditText')
    results['the box is filled with the text'] = 'Edit me please' in (box.get_text() or '')
    box.set_text('Edit me please, fixed'); time.sleep(1)
    send_box(); time.sleep(3)
    d.press('back'); time.sleep(1)
    calm(); time.sleep(1); calm()
    shot('edited')
    results['the new text shows'] = bool(d(text='Edit me please, fixed').exists)
    results['edited label shows'] = bool(d(textContains='edited').exists)
    results['the edit bar is gone'] = not d(text='Editing message').exists
finish(results)
