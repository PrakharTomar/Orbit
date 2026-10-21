# Emulator test for party games (demo group with pretend friends): Draw & Guess (finger drawing inside the
# scrolling game screen), Spy Among Us (dealing, a clue, a vote, the reveal), and the bucket list.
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


def wait_text(t, secs=30, contains=False):
    for _ in range(secs):
        calm()
        if (d(textContains=t) if contains else d(text=t)).exists:
            return True
        time.sleep(1)
    return False


w, h = d.window_size()


def up():
    d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.35, 0.2); time.sleep(1)


def play_now_for(game):
    """Scrolls the Play tab to a party game's tile and taps its Play now button."""
    for _ in range(14):
        if d(text=game).exists:
            name = d(text=game).info['bounds']
            best = None
            for i in range(d(text='Play now').count):
                b = d(text='Play now')[i].info['bounds']
                if b['top'] > name['bottom'] and abs(b['left'] - name['left']) < w * 0.3:
                    if best is None or b['top'] < best[1]['top']:
                        best = (i, b)
            if best:
                d(text='Play now')[best[0]].click(); return True
        up()
    shot('no-tile-' + game); print('No tile for', game); sys.exit(1)


time.sleep(25); calm()
adb('monkey', '-p', 'in.orbitapp.friends', '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(12); calm()
tap(d(textContains='Continue with Google'), 'sign-in'); time.sleep(4)

# ---- Draw & Guess
tap(d(text='Play'), 'play-tab'); time.sleep(2)
play_now_for('Draw & Guess'); time.sleep(5); calm(); shot('draw-lobby')
tap(d(text='Start game'), 'start'); time.sleep(2)
print('pick a word:', wait_text('Pick a word to draw', 10))
shot('draw-pick')
xml = d.dump_hierarchy()
# The first word choice sits right under "Only you will see it."
only = d(text='Only you will see it.').info['bounds']
d.click(w * 0.5, only['bottom'] + 60); time.sleep(2); calm()
print('word chosen:', wait_text('DRAW THIS (NO LETTERS!)', 10, contains=True) or wait_text('Draw this', 10, contains=True))
board = d(description='Drawing board')
if board.exists:
    b = board.info['bounds']
    x0, y0, x1, y1 = b['left'], b['top'], b['right'], b['bottom']
    # A zigzag and a circle-ish stroke. If the screen scrolled instead, the board would move.
    before = board.info['bounds']['top']
    d.swipe_points([(x0 + 60, y0 + 80), (x0 + 160, y0 + 300), (x0 + 260, y0 + 80), (x0 + 360, y0 + 300), (x0 + 460, y0 + 80)], 0.4)
    time.sleep(1)
    d.swipe_points([(x0 + 200, y1 - 120), (x0 + 300, y1 - 220), (x0 + 400, y1 - 120), (x0 + 300, y1 - 40), (x0 + 200, y1 - 120)], 0.4)
    time.sleep(1)
    print('screen stayed put while drawing:', abs(d(description='Drawing board').info['bounds']['top'] - before) < 5)
shot('drawn')
tap(d(text='Done drawing'), 'done-drawing'); time.sleep(2)
print('guessing step:', wait_text('Guess each one', 40, contains=True))
shot('guess')
for _ in range(4):
    box = d(text='What is it?')
    if not box.exists:
        up(); box = d(text='What is it?')
    if not box.exists: break
    box.set_text('kite'); time.sleep(0.5)
    d(text='Guess').click(); time.sleep(2)
print('reveal:', wait_text('It was:', 60, contains=True))
shot('draw-reveal')
up(); shot('draw-reveal-2')
tap(d(text='Finish & post results'), 'finish'); time.sleep(3); shot('draw-over')
print('game over:', d(text='Game over!').exists)
tap(d(text='Close'), 'close'); time.sleep(2)

# ---- Spy Among Us
tap(d(text='Play'), 'play-tab'); time.sleep(2)
d.swipe(w * 0.5, h * 0.3, w * 0.5, h * 0.9, 0.1); time.sleep(1)
play_now_for('Spy Among Us'); time.sleep(5); calm()
tap(d(text='Start game'), 'spy-start'); time.sleep(2)
tap(d(text='Deal Orbit’s words'), 'deal'); time.sleep(2); shot('spy-word')
print('secret word shown:', d(text='YOUR SECRET WORD').exists or d(textContains='secret word').exists)
d(className='android.widget.EditText').set_text('everyday thing'); time.sleep(0.5)
tap(d(text='Send clue'), 'send-clue'); time.sleep(1)
print('round 2:', wait_text('Clue round 2 of 3', 40)); shot('spy-round2')
tap(d(text='Riya'), 'suspect'); time.sleep(1)
tap(d(textStartsWith='Lock vote'), 'lock-vote'); time.sleep(1)
print('reveal:', wait_text('THE SPY WAS', 90, contains=True) or wait_text('The spy was', 5, contains=True))
shot('spy-reveal'); up(); shot('spy-board')
tap(d(text='Finish & post results'), 'spy-finish'); time.sleep(3)
tap(d(text='Close'), 'close2'); time.sleep(2)
tap(d(text='Chat'), 'chat'); time.sleep(3)
d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.2, 0.1); time.sleep(0.5)
d.swipe(w * 0.5, h * 0.75, w * 0.5, h * 0.2, 0.1); time.sleep(2)
print('results in chat:', d(textContains='Spy Among Us (1 round)').exists or d(textContains='🏆 Spy Among Us').exists)
shot('chat-results')
print('done')
