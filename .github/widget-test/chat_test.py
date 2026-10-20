# Emulator test for Chat and the group switcher (demo group): the message bar must sit above the
# keyboard, date labels and the floating date must show, and the group sheet must open cleanly.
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
    # The emulator sometimes shows "isn't responding" while it warms up; just wait it out.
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


w, h = d.window_size()
time.sleep(30); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm(); shot('open')
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4); calm()
tap(d(text='Chat'), 'chat-tab'); time.sleep(3); calm(); shot('chat')

# Keyboard: tap the message bar, type, and check the bar is above the keyboard.
tap(d(textStartsWith='Message'), 'message-bar'); time.sleep(3); calm()
d.send_keys('hello from the emulator'); time.sleep(2); shot('keyboard-open')
bar = d(className='android.widget.EditText')
ime = adb('dumpsys', 'input_method')
print('keyboard shown:', 'mInputShown=true' in ime)
if bar.exists:
    print('message bar bounds:', bar.info['bounds'], 'screen', w, h)
d.press('back'); time.sleep(2); shot('keyboard-closed')

# Swipe right on a message to reply.
msg = d(textContains='Exam week bro')
if msg.exists:
    b = msg.info['bounds']
    y = (b['top'] + b['bottom']) // 2
    d.swipe(b['left'] + 20, y, b['left'] + 260, y, 0.35)
    time.sleep(1.5); calm(); shot('swiped')
    print('swipe opened reply bar:', d(description='Cancel reply').exists)
    if d(description='Cancel reply').exists:
        d(description='Cancel reply').click(); time.sleep(1)
else:
    print('message to swipe not found')

# Long-press → "+" → full emoji picker → react with 🥹.
zoya = d(textContains='Somebody book the table')
if zoya.exists:
    zoya.long_click(1.0); time.sleep(1.5); calm(); shot('menu')
    if d(description='More emojis').exists:
        d(description='More emojis').click(); time.sleep(1.5); shot('picker')
        if d(description='React 🥹').exists:
            d(description='React 🥹').click(); time.sleep(1.5)
    print('🥹 reaction shown:', d(textContains='🥹').exists)
    shot('reacted')

# Send a message: Riya "types", has seen it, then replies; scroll up first to get the ↓ badge.
bar = d(className='android.widget.EditText')
tap(bar, 'message-bar-2'); time.sleep(1.5)
bar.set_text('Booking for 6 at 7?'); time.sleep(1)
tap(d(description='Send message'), 'send'); time.sleep(1.2); calm(); shot('typing')
print('typing shown:', d(textContains='is typing').exists)
d.press('back'); time.sleep(0.6)
d.swipe(w * 0.5, h * 0.3, w * 0.5, h * 0.8, 0.2); time.sleep(2.5); calm(); shot('badge')
print('badge shown:', d(descriptionContains='new messages').exists)
if d(descriptionContains='Go to the latest').exists:
    d(descriptionContains='Go to the latest').click(); time.sleep(1.5)
shot('latest')
print('seen by shown:', d(textContains='Seen by').exists, '| reply visible:', d(textContains='Haha').exists)

# Floating date: drag the chat up a little and capture while it's moving.
d.swipe(w * 0.5, h * 0.35, w * 0.5, h * 0.7, 0.25)
shot('scrolling')
time.sleep(3); shot('after-scroll')

# Group sheet: open, catch it mid-way, then fully open.
tap(d(textContains='The Gang'), 'group-pill')
time.sleep(0.12); shot('sheet-opening')
time.sleep(1.2); shot('sheet-open')
d.press('back'); time.sleep(1.5); shot('sheet-closed')

# Dark mode sheet (rounded corners against a dark backdrop).
adb('cmd', 'uimode', 'night', 'yes'); time.sleep(6)
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(6)
if d(text='Chat').exists:
    d(text='Chat').click(); time.sleep(2)
if d(textContains='The Gang').exists:
    d(textContains='The Gang').click(); time.sleep(1.5); shot('sheet-dark')
adb('cmd', 'uimode', 'night', 'no')
print('done')
