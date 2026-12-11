import base64, io, json, unittest
from wsgiref.util import setup_testing_defaults
import fitz, website

def request(path, payload=None, headers=None):
    env={};setup_testing_defaults(env);env['PATH_INFO']=path
    if payload is not None:
        b=json.dumps(payload).encode();env.update(REQUEST_METHOD='POST',CONTENT_LENGTH=str(len(b)),CONTENT_TYPE='application/json',HTTP_X_LOCAL_TOKEN='waseem-native-v1');env['wsgi.input']=io.BytesIO(b)
    env.update(headers or {});meta=[]
    body=b''.join(website.application(env,lambda status,hs:meta.extend([status,hs])))
    return meta[0],dict(meta[1]),body

class SiteTests(unittest.TestCase):
    def test_home(self):
        s,h,b=request('/');self.assertEqual(s,'200 OK');self.assertIn(b'Advanced PDF Editor',b);self.assertIn(b'CDR to older version',b)
    def test_editor(self):
        s,h,b=request('/tools/native-pdf/');self.assertEqual(s,'200 OK');self.assertIn(b'Pointer / Move',b);self.assertIn(b'/api/native/status',b)
    def test_old_editor(self):
        s,h,b=request('/tools/edit-pdf/');self.assertEqual(s,'200 OK');self.assertIn(b'OCR',b);self.assertIn(b'/tools/native-pdf/',b)
    def test_status(self):
        self.assertEqual(json.loads(request('/api/native/status')[2])['engine'],'waseem-native-v1')
    def test_api_roundtrip(self):
        with fitz.open() as d:
            p=d.new_page();p.insert_text((72,72),'Sample heading');p.insert_text((72,150),'Keep this text');data=base64.b64encode(d.tobytes()).decode()
        s,h,b=request('/api/native/preview',{'pdf':data,'page':0});self.assertEqual(s,'200 OK');self.assertEqual(json.loads(b)['blocks'][0]['text'],'Sample heading')
        s,h,b=request('/api/native/edit',{'pdf':data,'page':0,'op':{'action':'move','index':0,'x':180,'y':300}});self.assertEqual(s,'200 OK');
        with fitz.open(stream=base64.b64decode(json.loads(b)['pdf']),filetype='pdf') as d:
            self.assertEqual(d[0].get_text().count('Sample heading'),1);self.assertIn('Keep this text',d[0].get_text());self.assertAlmostEqual(website.editor.blocks(d[0])[-1]['origin'][0],180)
    def test_cross_origin(self):
        self.assertEqual(request('/api/native/edit',{}, {'HTTP_SEC_FETCH_SITE':'cross-site'})[0],'403 Forbidden')
    def test_private_files(self):
        for path in ('/../website.py','/server/editor.py','/requirements.txt'):
            self.assertEqual(request(path)[0],'404 Not Found')
    def test_js_mime(self):
        self.assertEqual(request('/tools/pdf-editor.mjs')[1]['Content-Type'],'text/javascript')
if __name__=='__main__':unittest.main(verbosity=2)
