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


w, h = d.window_size()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(15); shot('open')
if d(textContains='Continue with Google').exists:
    d(textContains='Continue with Google').click(); time.sleep(4)
d(text='Chat').click(); time.sleep(3); shot('chat')

# Keyboard: tap the message bar, type, and check the bar is above the keyboard.
d(textStartsWith='Message').click(); time.sleep(3)
d.send_keys('hello from the emulator'); time.sleep(2); shot('keyboard-open')
bar = d(className='android.widget.EditText')
ime = adb('dumpsys', 'input_method')
print('keyboard shown:', 'mInputShown=true' in ime)
if bar.exists:
    print('message bar bounds:', bar.info['bounds'], 'screen', w, h)
d.press('back'); time.sleep(2); shot('keyboard-closed')

# Floating date: drag the chat up a little and capture while it's moving.
d.swipe(w * 0.5, h * 0.35, w * 0.5, h * 0.7, 0.25)
shot('scrolling')
time.sleep(3); shot('after-scroll')

# Group sheet: open, catch it mid-way, then fully open.
d(textContains='The Gang').click()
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
