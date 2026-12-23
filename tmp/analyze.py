with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

import re

# Search for animation mode handling
print("Searching for animation references in Railway bundle...")
for m in re.finditer(r'animation', text):
    start = max(0, m.start() - 60)
    end = min(len(text), m.end() + 100)
    snippet = text[start:end]
    if 'mode' in snippet or 'ribbon' in snippet or 'tab' in snippet or 'Floating' in snippet or 'Window' in snippet:
        print("--- SNIPPET ---")
        print(snippet)

# Search for GameLobby buttons
print("\nSearching for GameLobby headers...")
for m in re.finditer(r'onOpenFriends|onOpenProfile', text):
    start = max(0, m.start() - 100)
    end = min(len(text), m.end() + 100)
    print("--- LOBBY SNIPPET ---")
    print(text[start:end])
