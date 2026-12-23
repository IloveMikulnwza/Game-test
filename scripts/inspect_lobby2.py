with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

idx = text.find('useState(`latest`)')
if idx != -1:
    print(text[idx+1500:idx+3500])
