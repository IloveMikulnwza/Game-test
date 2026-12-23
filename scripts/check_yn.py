with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

import re
matches = [m.start() for m in re.finditer(r'\[\s*yn\s*,', text)]
for m in matches:
    print("Definition of yn:", text[m-20:m+200])

matches2 = [m.start() for m in re.finditer(r'yn\s*&&', text)]
for m in matches2:
    print("Render of yn:", text[m-20:m+500])
