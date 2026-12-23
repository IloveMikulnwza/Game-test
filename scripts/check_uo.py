with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

import re
matches = [m.start() for m in re.finditer(r'uo\s*=\s*', text)]
for m in matches:
    print("Match at", m)
    print(text[m-20:m+300])
