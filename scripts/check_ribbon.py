with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

idx = text.find('{id:`animation`,label:`อนิเมชั่น (Eclipse)`}')
if idx != -1:
    print("Found tabs, now looking for handler:")
    print(text[idx-500:idx+800])
