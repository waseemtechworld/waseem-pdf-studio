"""Local-only PDF text workspace. Run with Python 3.10+ and PyMuPDF 1.26.7."""
import base64, json, math, re, secrets, threading, webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
import fitz
ROOT=Path(__file__).resolve().parent
TOKEN=secrets.token_urlsafe(32)
MAX_BYTES=30*1024*1024
FONTS={'Helvetica':'helv','Helvetica Bold':'hebo','Helvetica Italic':'heit','Times':'tiro','Times Bold':'tibo','Courier':'cour'}

def open_pdf(data):
    if not data or len(data)>MAX_BYTES: raise ValueError('PDF must be between 1 byte and 30 MB.')
    doc=fitz.open(stream=data,filetype='pdf')
    if doc.needs_pass or not len(doc): doc.close(); raise ValueError('Encrypted or empty PDF is not supported.')
    return doc

def get_page(doc,n):
    if type(n) is not int or not 0<=n<len(doc): raise ValueError('Invalid page.')
    p=doc[n]
    if p.rotation or p.rect.width>2000 or p.rect.height>2000: raise ValueError('Rotated or oversized pages are not supported in this local editor.')
    return p

def blocks(p):
    out=[]
    for b in p.get_text('dict',flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)['blocks']:
        for line in b.get('lines',[]):
            if line.get('wmode') or abs(line['dir'][0]-1)>0.01 or abs(line['dir'][1])>0.01: continue
            for s in line['spans']:
                if not s['text'].strip(): continue
                font=s['font'].lower(); family='Times' if 'times' in font else 'Courier' if 'courier' in font else 'Helvetica'
                if 'bold' in font and family!='Courier': family+=' Bold'
                elif ('italic' in font or 'oblique' in font) and family=='Helvetica': family+=' Italic'
                out.append(dict(text=s['text'],box=list(s['bbox']),origin=list(s['origin']),size=s['size'],font=family,color='#%06x'%s['color']))
    return out

def preview(data,n):
    with open_pdf(data) as doc:
        p=get_page(doc,n)
        pm=p.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
        return dict(count=len(doc),width=p.rect.width,height=p.rect.height,blocks=blocks(p),image=base64.b64encode(pm.tobytes('png')).decode())

def apply(data,n,op):
    with open_pdf(data) as doc:
        p=get_page(doc,n); spans=blocks(p); action=op.get('action')
        if action not in ('replace','delete','add','move'): raise ValueError('Unknown editing action.')
        target=None
        if action!='add':
            i=op.get('index')
            if type(i) is not int or not 0<=i<len(spans): raise ValueError('Select a text block first.')
            target=spans[i]
        if action!='delete':
            if action=='move':
                text=target['text']; size=target['size']; color=target['color']; family=target['font']
            else:
                text=op.get('text',''); size=float(op.get('size',12)); color=op.get('color','#000000'); family=op.get('font','Helvetica')
            if not isinstance(text,str) or not text.strip() or len(text)>500 or any(ord(c)<32 or ord(c)>126 for c in text): raise ValueError('This editor accepts single-line printable English text only.')
            if not math.isfinite(size) or not 6<=size<=96 or family not in FONTS or not re.fullmatch(r'#[0-9a-fA-F]{6}',color): raise ValueError('Invalid text style.')
            font=FONTS[family]; rgb=tuple(int(color[i:i+2],16)/255 for i in (1,3,5))
            x,y=target['origin'] if action=='replace' else (float(op['x']),float(op['y']))
            if action=='move' and math.hypot(x-target['origin'][0],y-target['origin'][1])<0.01: return data
            width=fitz.get_text_length(text,fontname=font,fontsize=size)
            newbox=fitz.Rect(x,y-size*1.1,x+width,y+size*.3)
            if not all(math.isfinite(v) for v in newbox) or not p.rect.contains(newbox): raise ValueError('Text would extend beyond page. Choose another location or smaller size.')
            for j,s in enumerate(spans):
                if target is not None and j==i: continue
                inter=newbox & fitz.Rect(s['box'])
                if inter.get_area()>1: raise ValueError('New text would overlap another text block. Reduce size or shorten text.')
        if target:
            # Tight vertical band intersects only the chosen baseline; fail on overlapping spans.
            r=fitz.Rect(target['box']); baseline=target['origin'][1]; band=fitz.Rect(r.x0+.01,baseline-target['size']*.20,r.x1-.01,baseline-target['size']*.10)
            if band.is_empty: raise ValueError('Text selection is too small.')
            for j,s in enumerate(spans):
                if j!=i and (band & fitz.Rect(s['box'])).get_area()>0.01: raise ValueError('Selected text overlaps another block; no change was made.')
            p.add_redact_annot(band,fill=False,cross_out=False)
            p.apply_redactions(images=0,graphics=0,text=0)
            # Fail closed if any selected text remains or other text is lost.
            from collections import Counter
            before=Counter(s['text'].strip() for s in spans)
            before[target['text'].strip()]-=1
            after=Counter(s['text'].strip() for s in blocks(p))
            if +before!=+after: raise ValueError('PDF text structure is complex; safe removal could not be verified. No change was made.')
        if action!='delete': p.insert_text((x,y),text,fontsize=size,fontname=font,color=rgb,overlay=True)
        return doc.tobytes(garbage=4,deflate=True)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send_data(self,data,kind='application/json',status=200):
        self.send_response(status); self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(data)
    def do_GET(self):
        if self.path!='/': self.send_data(b'Not found','text/plain',404);return
        self.send_data((ROOT/'index.html').read_text(encoding='utf-8').replace('__LOCAL_TOKEN__',TOKEN).encode(),'text/html; charset=utf-8')
    def do_POST(self):
        try:
            if self.headers.get('X-Local-Token')!=TOKEN: self.send_data(b'{"error":"Unauthorized"}',status=403);return
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<MAX_BYTES*1.5: raise ValueError('Invalid request size.')
            q=json.loads(self.rfile.read(length)); data=base64.b64decode(q['pdf'],validate=True)
            if self.path=='/preview': result=preview(data,q['page'])
            elif self.path=='/edit': result={'pdf':base64.b64encode(apply(data,q['page'],q['op'])).decode()}
            else: raise ValueError('Unknown endpoint.')
            self.send_data(json.dumps(result).encode())
        except Exception as e: self.send_data(json.dumps({'error':str(e)[:350]}).encode(),status=400)

def main():
    server=HTTPServer(('127.0.0.1',0),Handler); url=f'http://127.0.0.1:{server.server_port}/'; print('Local editor:',url,flush=True); threading.Timer(.3,lambda:webbrowser.open(url)).start();server.serve_forever()
if __name__=='__main__': main()
