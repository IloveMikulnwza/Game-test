with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    r_text = f.read()

import re

print("=== Check Leaderboard in Railway ===")
for m in re.finditer(r'Server Players|Leaderboard', r_text):
    start = max(0, m.start() - 150)
    end = min(len(r_text), m.end() + 250)
    print("Match at", m.start(), ":", r_text[start:end])

print("\n=== Check Animation in Railway ===")
for m in re.finditer(r'AnimationEditor|showAnimationWindow|ResizableFloatingWindow', r_text):
    start = max(0, m.start() - 100)
    end = min(len(r_text), m.end() + 150)
    print("Animation Match:", r_text[start:end])

print("\n=== Check Mobile Viewport in Railway ===")
for m in re.finditer(r'bottom-20|bottom-16|bottom-6|bottom-8|จอยเดิน', r_text):
    start = max(0, m.start() - 100)
    end = min(len(r_text), m.end() + 150)
    print("Viewport Mobile Match:", r_text[start:end])
