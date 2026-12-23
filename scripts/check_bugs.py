with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

# Check App.tsx state & handlers
print("=== Check Leaderboard & Profile in App.tsx ===")
idx = text.find('setSelectedProfilePlayer') # or profile modal state
print("setSelectedProfilePlayer in Railway:", text.count('setSelectedProfilePlayer'))

# Check onSelectPlayer in Leaderboard
idx_lb = text.find('onSelectPlayer:')
while idx_lb != -1:
    print("Leaderboard onSelectPlayer:", text[idx_lb-50:idx_lb+100])
    idx_lb = text.find('onSelectPlayer:', idx_lb + 1)

# Check ResizableFloatingWindow
print("ResizableFloatingWindow in Railway:", text.count('ResizableFloatingWindow'), text.count('resizable'))

# Check Animation in App.tsx
idx_anim = text.find('mode===`animation`')
if idx_anim != -1:
    print("mode===`animation` found:", text[idx_anim-50:idx_anim+200])
else:
    print("mode===`animation` not found")

idx_anim2 = text.find('showAnimationWindow')
if idx_anim2 != -1:
    print("showAnimationWindow found:", text[idx_anim2-50:idx_anim2+200])
else:
    print("showAnimationWindow not found")
