with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

import re
matches = [m.start() for m in re.finditer(r'ribbonTab===[\'"`]animation[\'"`]', text)]
print("ribbonTab===animation matches:", len(matches))
for m in matches:
    print(text[m-50:m+250])

matches2 = [m.start() for m in re.finditer(r'id:[\'"`]animation[\'"`]', text)]
print("id:animation matches:", len(matches2))
for m in matches2:
    print(text[m-50:m+250])
