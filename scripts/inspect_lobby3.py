with open('/tmp/railway_index.js', 'r', encoding='utf-8', errors='ignore') as f:
    text = f.read()

# Let's search for "popular" or "sort" in GameLobby
idx = text.find('T===`popular`')
if idx != -1:
    print("Found sorting logic:")
    # Print the JSX that uses T (the sort filter)
    idx2 = text.find('`popular`', idx + 20)
    if idx2 != -1:
        print(text[idx2-100:idx2+300])
    else:
        print("Second popular not found")
