with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

import re
matches = [m.start() for m in re.finditer(r'\byn\b', text)]
print("Total yn matches:", len(matches))
for m in matches[:15]:
    print("Match at", m, ":", text[max(0, m-40):min(len(text), m+80)])
