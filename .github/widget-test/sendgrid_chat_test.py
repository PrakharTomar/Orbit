# Emulator test (demo group, grids already full): a finished photo grid waits for "Send to chat" and only then
# posts its card; the card can be swiped to reply to.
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

def find_send():
    return scroll_to(d(text='Send to chat'), tries=8) or scroll_to(d(text='Send to chat'), tries=16, down=False)


found = find_send()
if not found:
    tap(d(descriptionStartsWith='Play'), 'play tab'); time.sleep(2)
    found = find_send()
shot('review-state')
results['a full grid shows "All done" and Send to chat'] = found and bool(d(text='All done! Check your grid').exists)

tap(d(descriptionStartsWith='Chat'), 'chat tab'); time.sleep(3); calm()
results['nothing posted to the chat before sending'] = not scroll_to(d(textContains='You finished'), tries=6, down=False)
shot('chat-before')

# back to the grid and send it
for tab in ['Today', 'Play']:
    tap(d(descriptionStartsWith=tab), tab); time.sleep(2)
    if find_send():
        break
d(text='Send to chat').click(); time.sleep(3)
shot('after-send')
results['it says Sent to chat ✓ afterwards'] = scroll_to(d(text='Sent to chat ✓'), tries=6, down=False) or bool(d(text='Sent to chat ✓').exists)

tap(d(descriptionStartsWith='Chat'), 'chat tab'); time.sleep(3); calm()
card = d(textContains='You finished')
results['the card is in the chat after sending'] = scroll_to(card, tries=10, down=False)
shot('card')
if results['the card is in the chat after sending']:
    b = card.info['bounds']
    y = (b['top'] + b['bottom']) // 2
    d.swipe(int(w * 0.2), y, int(w * 0.8), y, 0.35); time.sleep(1.2)
    calm(); time.sleep(1); calm()
    shot('reply-bar')
    results['swiping the card starts a reply'] = bool(d(description='Cancel reply').exists)
    results['the reply quotes the card'] = bool(d(textContains='Finished a photo game').exists)
    box = d(className='android.widget.EditText')
    if box.exists:
        box.set_text('great grid'); time.sleep(1)
        send_box(); time.sleep(3)
        calm(); time.sleep(1); calm()
        shot('sent-reply')
        results['the reply is sent with the quote'] = bool(d(text='great grid').exists) and not d(description='Cancel reply').exists
finish(results)
