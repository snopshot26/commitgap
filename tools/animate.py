"""Build the README replay with Pillow and locally installed Lato and Fira Code."""
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / "assets/commitgap.gif"
BG, PANEL, GRID, TRACK = "#0b1120", "#141f34", "#202e44", "#374961"
TEXT, MUTED, MINT, CORAL = "#f5f9ff", "#b4c4df", "#6ef5c4", "#ff876f"
OPEN, BLUE, SHADE = "#442831", "#94baff", "#173e3e"
X = (250, 382, 514, 646, 778, 910)
A, B, READER = 153, 239, 325
CAPTIONS = (
    "A inserts 41 and keeps the transaction open",
    "B commits 42 while 41 is still open",
    "Poll 1 reads 42 and saves the cursor",
    "The reader restarts with its cursor at 42",
    "A commits 41 behind the cursor",
    "Poll 2 finds no rows with id > 42",
)


@lru_cache(None)
def font(size, mono=False):
    family = "FiraCode-Bold.ttf" if mono else "Lato-Heavy.ttf"
    try:
        return ImageFont.truetype(family, size)
    except OSError:
        return ImageFont.truetype("DejaVuSansMono-Bold.ttf" if mono else "DejaVuSans-Bold.ttf", size)


def scene(step, head):
    image = Image.new("RGB", (1000, 510), BG)
    draw = ImageDraw.Draw(image)

    def label(x, y, text, size, color=TEXT, align="lm", mono=False, limit=940):
        while font(size, mono).getlength(text) > limit:
            size -= 1
        draw.text((x, y), text, color, font(size, mono), anchor=align)

    def dot(x, y, r, fill):
        draw.ellipse((x-r, y-r, x+r, y+r), fill)

    def event(x, y, value, color, width=94, fill=None):
        draw.rounded_rectangle((x-width//2, y-28, x+width//2, y+28), 14,
                               fill or color, color, 3)
        if value.startswith("✓"):
            draw.line([(x-39, y), (x-29, y+10), (x-13, y-10)], BG, 6, joint="curve")
            label(x+15, y-1, value[1:], 34, BG, "mm", True)
        else:
            label(x, y-1, value, 33, color if fill else BG, "mm", True, width-12)

    # A small fork in the time axis forms the wordmark.
    draw.line([(40, 64), (60, 64), (81, 36)], MINT, 6)
    dot(40, 64, 8, MINT)
    dot(81, 36, 8, MINT)
    dot(81, 64, 8, CORAL)
    label(108, 48, "CommitGap", 52)
    label(960, 51, "PostgreSQL  /  SnopShot", 28, MUTED, "rm", True)
    draw.line((38, 98, 962, 98), GRID, 2)
    for x in X:
        for y in range(114, 368, 12):
            dot(x, y, 1, TRACK)
    for y, name in [(A, "Writer A"), (B, "Writer B"), (READER, "Reader")]:
        label(38, y-2, name, 34, TEXT, limit=144)
        draw.line((196, y, 962, y), GRID, 4)
        draw.line((196, y, head, y), TRACK, 4)
    if step < 6:
        draw.line((head, 114, head, 365), BLUE, 2)
        draw.polygon([(head-8, 110), (head+8, 110), (head, 120)], BLUE)
        dot(head, 365, 5, BLUE)

    end = min(X[4], head)
    draw.line((X[0], A, end, A), CORAL, 6)
    if end > 600:
        draw.rounded_rectangle((423, A-23, 549, A+23), 8, BG)
        label(486, A-2, "open", 29, CORAL, "mm", True)
    event(X[0], A, "41", CORAL, 86, OPEN)
    if step >= 1:
        if step >= 2:
            draw.line((X[1], B, X[2], READER), MINT, 5)
        event(X[1], B, "✓42", MINT, 110)
    if step >= 2:
        event(X[2], READER, "42", BLUE)
    if step >= 3:
        x, y = X[3], READER
        dot(x, y, 29, PANEL)
        draw.arc((x-19, y-19, x+19, y+19), 0, 313, BLUE, 5)
        draw.polygon([(x+18, y-6), (x+17, y-24), (x+3, y-10)], BLUE)
    if step >= 4:
        if step >= 5:
            for i in range(0, 100, 9):
                draw.line([(X[4]+132*t/100, A+172*t/100) for t in (i, i+5)], CORAL, 4)
        event(X[4], A, "✓41", MINT, 110)
    if step >= 5:
        event(X[5], READER, "∅", CORAL, 94, OPEN)

    if step < 6:
        draw.rounded_rectangle((36, 389, 964, 482), 18, PANEL)
        label(62, 433, f"{step+1}/6", 30, BLUE, mono=True)
        label(155, 433, CAPTIONS[step], 40, limit=780)
    else:
        for x, color, fill, title in [(36, CORAL, OPEN, "Cursor misses 41"),
                                      (512, MINT, SHADE, "Ledger reads 41")]:
            draw.rounded_rectangle((x, 389, x+452, 482), 18, fill)
            label(x+226, 433, title, 41, color, "mm", limit=422)
    return image


def build():
    # A single palette keeps stationary labels pixel-identical between frames.
    swatches = Image.new("RGB", (1000, 510*7))
    for step in range(7):
        swatches.paste(scene(step, X[min(5, step)]), (0, step*510))
    palette = swatches.quantize(96, method=Image.Quantize.FASTOCTREE)
    frames, delays = [], []

    def push(step, x, ms):
        frames.append(scene(step, x).quantize(palette=palette, dither=Image.Dither.NONE))
        delays.append(ms)

    for step, x in enumerate(X):
        push(step, x, 1800)
        if step < 5:
            for dx in (12, 40, 92, 120):
                push(step, x+dx, 60)
    push(6, X[-1], 3400)
    OUT.parent.mkdir(exist_ok=True)
    frames[0].save(OUT, save_all=True, append_images=frames[1:], optimize=True,
                   duration=delays, loop=0, disposal=1)
    with Image.open(OUT) as gif:
        assert gif.size == (1000, 510) and gif.n_frames == len(delays)
        for i, delay in enumerate(delays):
            gif.seek(i)
            gif.load()
            assert gif.info["duration"] == delay
    print(f"{len(frames)} frames, {sum(delays)} ms, {OUT.stat().st_size} bytes")
    assert OUT.stat().st_size < 275_000


if __name__ == "__main__":
    build()
