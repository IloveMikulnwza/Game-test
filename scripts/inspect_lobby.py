with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

idx = text.find('useState(`latest`)')
if idx != -1:
    print("--- GameLobby in Railway ---")
    print(text[idx-50:idx+1500])
else:
    print("useState(`latest`) not found")
