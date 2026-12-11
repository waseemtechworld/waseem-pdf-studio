import json, os, subprocess, sys, unittest
from unittest.mock import patch
import website
from test_website import request

class HostingTests(unittest.TestCase):
    def test_health(self):
        with patch.object(website,'HOSTED',True):
            self.assertEqual(request('/healthz')[0],'200 OK')
            self.assertEqual(request('/')[0],'401 Unauthorized')
    def test_public_status_and_source(self):
        with patch.object(website,'HOSTED',True),patch.object(website,'PUBLIC',True),patch.object(website,'SOURCE_URL','https://github.com/example/source'):
            self.assertEqual(request('/')[0],'200 OK')
            self.assertIn(b'Corresponding source code',request('/')[2])
            self.assertEqual(json.loads(request('/api/native/status')[2])['maxMB'],10)
            self.assertEqual(request('/source')[1]['Location'],'https://github.com/example/source')
    def test_public_missing_license(self):
        env=dict(os.environ,WASEEM_HOSTED='1',WASEEM_PUBLIC='1',WASEEM_LICENSE_ACCEPTED='',WASEEM_SOURCE_URL='')
        p=subprocess.run([sys.executable,'-c','import website'],env=env,capture_output=True)
        self.assertNotEqual(p.returncode,0)
    def test_public_request_limit(self):
        with patch.object(website,'HOSTED',True),patch.object(website,'PUBLIC',True),patch.object(website,'RATE',{}):
            self.assertEqual(request('/api/native/edit',{}, {'CONTENT_LENGTH':str(16*1024*1024)})[0],'413 Payload Too Large')
            for _ in range(34):request('/api/native/edit',{})
            self.assertEqual(request('/api/native/edit',{})[0],'429 Too Many Requests')
if __name__=='__main__':unittest.main(verbosity=2)
