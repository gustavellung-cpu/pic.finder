import sys,json
phones=[(runtime,d) for runtime,devices in json.load(sys.stdin)['devices'].items()
        if '.iOS-' in runtime for d in devices if d['name'].startswith('iPhone')]
# Prefer a standard iOS 18.5 device when matching iOS runtimes are installed.
phones.sort(key=lambda t:('iOS-18-5' in t[0], t[1]['name']=='iPhone 16',t[0]),reverse=True)
print(phones[0][1]['udid'])
