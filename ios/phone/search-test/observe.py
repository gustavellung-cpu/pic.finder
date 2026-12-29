from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json
from pathlib import Path
import os

class Observer(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory='ios/App/App/public',**kwargs)

    def do_POST(self):
        size=int(self.headers.get('Content-Length',0))
        if self.path!='/test-observer' or self.headers.get('Origin')!='http://127.0.0.1:39181' or not 1<=size<=65536:
            return self.send_error(403)
        obj=json.loads(self.rfile.read(size))
        if obj.get('phase') not in ['startup','loading','import','index','gallery','queries','results','passed','failed']:
            return self.send_error(400)
        Path('status.tmp').write_text(json.dumps(obj,ensure_ascii=False),encoding='utf-8')
        os.replace('status.tmp','search.json')
        self.send_response(204)
        self.end_headers()

ThreadingHTTPServer(('127.0.0.1',39181), Observer).serve_forever()
