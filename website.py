"""Integrated private evaluation site; WSGI application and Windows launcher."""
import base64, binascii, hmac, json, mimetypes, os, sys, webbrowser, time
from collections import OrderedDict
from urllib.parse import urlparse
from html import escape
from pathlib import Path
from wsgiref.simple_server import make_server
ROOT=Path(__file__).resolve().parent
SITE=ROOT/'site'
sys.path.insert(0,str(ROOT/'server'))
import editor
MAX_BODY=42*1024*1024
PUBLIC_MAX_BYTES=10*1024*1024
RATE=OrderedDict()
PASSWORD=os.environ.get('WASEEM_PREVIEW_PASSWORD','')
HOSTED=os.environ.get('WASEEM_HOSTED')=='1'
PUBLIC=HOSTED and os.environ.get('WASEEM_PUBLIC')=='1'
SOURCE_URL=os.environ.get('WASEEM_SOURCE_URL','')
if PUBLIC and (os.environ.get('WASEEM_LICENSE_ACCEPTED')!='AGPL-3.0' or urlparse(SOURCE_URL).scheme!='https' or not urlparse(SOURCE_URL).netloc):
    raise RuntimeError('Public mode requires confirmed AGPL compliance and an HTTPS corresponding-source repository URL.')
if HOSTED and not PUBLIC and len(PASSWORD)<16: raise RuntimeError('Hosted preview requires WASEEM_PREVIEW_PASSWORD of at least 16 characters.')

def application(env,start):
    path=env.get('PATH_INFO','/'); method=env.get('REQUEST_METHOD','GET')
    def send(body,status='200 OK',kind='application/json',extra=()):
        start(status,[('Content-Type',kind),('Content-Length',str(len(body))),('X-Content-Type-Options','nosniff'),('X-Frame-Options','SAMEORIGIN'),('Referrer-Policy','strict-origin' if PUBLIC and path=='/' and method=='GET' and status=='200 OK' else 'no-referrer'),('Cache-Control','no-store')]+list(extra));return [body]
    def result(value,status='200 OK'):return send(json.dumps(value).encode(),status)
    if path=='/healthz' and method=='GET':return result({'ok':True})
    if HOSTED and not PUBLIC:
        expected='Basic '+base64.b64encode(('preview:'+PASSWORD).encode()).decode()
        if not hmac.compare_digest(env.get('HTTP_AUTHORIZATION',''),expected):return send(b'Private preview. Authentication required.','401 Unauthorized','text/plain',[('WWW-Authenticate','Basic realm="Waseem private preview"'),('X-Robots-Tag','noindex')])
    if path=='/api/native/status' and method=='GET':return result({'engine':'waseem-native-v1','local':not HOSTED,'maxMB':10 if HOSTED else 30})
    if path=='/source' and method=='GET':
        if not PUBLIC:return result({'error':'Public source link not configured'},'404 Not Found')
        return send(b'', '302 Found','text/plain',[('Location',SOURCE_URL)])
    if path.startswith('/api/'):
        if path not in ('/api/native/preview','/api/native/edit') or method!='POST':return result({'error':'Endpoint not found'},'404 Not Found')
        if env.get('HTTP_X_LOCAL_TOKEN')!='waseem-native-v1' or env.get('HTTP_SEC_FETCH_SITE') not in (None,'same-origin','none'):return result({'error':'Same-origin requests only'},'403 Forbidden')
        if env.get('CONTENT_TYPE','').split(';')[0]!='application/json':return result({'error':'JSON required'},'415 Unsupported Media Type')
        try:
            size=int(env.get('CONTENT_LENGTH') or 0)
            if HOSTED:
                # Conservative global quota for the single free-plan worker.
                now=time.monotonic(); key=int(now//60)
                for old in list(RATE):
                    if old<key-1: RATE.pop(old,None)
                if RATE.get(key,0)>=35:return result({'error':'Free service is busy. Try again in a minute.'},'429 Too Many Requests')
                RATE[key]=RATE.get(key,0)+1
            if not 0<size<=(15*1024*1024 if HOSTED else MAX_BODY):return result({'error':'Request exceeds size limit'},'413 Payload Too Large')
            q=json.loads(env['wsgi.input'].read(size)); data=base64.b64decode(q['pdf'],validate=True)
            if HOSTED and len(data)>PUBLIC_MAX_BYTES:return result({'error':'Free hosted editor accepts PDFs up to 10 MB.'},'413 Payload Too Large')
            if HOSTED:
                with editor.open_pdf(data) as probe:
                    if len(probe)>100:return result({'error':'Free hosted editor accepts up to 100 pages.'},'413 Payload Too Large')
            if path.endswith('/preview'):value=editor.preview(data,q['page'])
            else:value={'pdf':base64.b64encode(editor.apply(data,q['page'],q['op'])).decode()}
            return result(value)
        except Exception as e:return result({'error':str(e)[:300] if isinstance(e,ValueError) else 'The PDF could not be processed.'},'400 Bad Request')
    if method not in ('GET','HEAD'):return result({'error':'Method not allowed'},'405 Method Not Allowed')
    try:
        dest=(SITE/path.lstrip('/')).resolve()
        if not dest.is_relative_to(SITE.resolve()) or any(p.startswith('.') for p in Path(path).parts if p!='/'):raise ValueError()
        if dest.is_dir():dest=dest/'index.html'
        if not dest.is_file():raise ValueError()
        kind={'.mjs':'text/javascript','.js':'text/javascript','.wasm':'application/wasm'}.get(dest.suffix,mimetypes.guess_type(dest.name)[0] or 'application/octet-stream')
        body=dest.read_bytes() if method=='GET' else b''
        if PUBLIC and dest.suffix=='.html' and method=='GET':
            notice=('<p style="padding:12px;text-align:center;font:14px system-ui">Free hosted service · <a href="/source">Corresponding source code</a> · <a href="/privacy.html">Privacy &amp; limits</a></p>').encode()
            body=body.replace(b'</body>',notice+b'</body>')
        return send(body,kind=kind,extra=[('X-Robots-Tag','noindex')] if HOSTED and not PUBLIC else [])
    except (OSError,ValueError):return send(b'Not found','404 Not Found','text/plain')

if __name__=='__main__':
    if HOSTED:raise SystemExit('Use a production WSGI server for hosted evaluation; see deployment notes.')
    server=make_server('127.0.0.1',0,application)
    url=f'http://127.0.0.1:{server.server_port}/';print('WASEEM PDF Studio:',url,flush=True)
    webbrowser.open(url);server.serve_forever()
