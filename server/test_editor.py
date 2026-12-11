import unittest, fitz, editor, tempfile
from pathlib import Path
from collections import Counter

class TextEditorTests(unittest.TestCase):
    def setUp(self):
        with fitz.open() as d:
            p=d.new_page(width=500,height=400)
            p.insert_text((40,55),'Computer Studies',fontsize=18,fontname='hebo')
            p.insert_text((40,100),'Microsoft Excel',fontsize=12)
            p.insert_text((40,135),'Practice exercise',fontsize=12)
            p.insert_text((40,175),'Microsoft Excel',fontsize=12)
            p.draw_rect((30,210,470,290),color=(.2,.3,.4),width=1)
            d.new_page().insert_text((40,50),'Second page remains unchanged.')
            self.pdf=d.tobytes()
    def edit(self,action,index=0,**kw):
        return editor.apply(self.pdf,0,dict(action=action,index=index,**kw))
    def test_preview(self):
        v=editor.preview(self.pdf,0);self.assertEqual(v['count'],2);self.assertEqual(len(v['blocks']),4);self.assertTrue(v['image'])
    def test_replace(self):
        b=self.edit('replace',1,text='Spreadsheet basics',size=12,font='Helvetica',color='#000000')
        with fitz.open(stream=b,filetype='pdf') as d:
            t=d[0].get_text();self.assertEqual(t.count('Microsoft Excel'),1);self.assertIn('Spreadsheet basics',t);self.assertIn('Practice exercise',t);self.assertIn('Second page remains unchanged.',d[1].get_text());self.assertEqual(len(d[0].get_drawings()),1)
            d[0].get_pixmap(matrix=fitz.Matrix(2,2)).save(str(Path(tempfile.gettempdir())/'waseem_native_after.png'))
            d.save(str(Path(tempfile.gettempdir())/'waseem_native_after.pdf'))
    def test_delete(self):
        b=self.edit('delete',1)
        with fitz.open(stream=b,filetype='pdf') as d: self.assertEqual(d[0].get_text().count('Microsoft Excel'),1);self.assertIn('Practice exercise',d[0].get_text())
    def test_add(self):
        b=self.edit('add',text='Lesson one',size=14,font='Helvetica Bold',color='#123456',x=40,y=330)
        with fitz.open(stream=b,filetype='pdf') as d:self.assertIn('Lesson one',d[0].get_text())
    def test_overlap_rejected(self):
        with self.assertRaisesRegex(ValueError,'overlap'): self.edit('add',text='Overlap',size=12,x=40,y=100)
    def test_unsupported_text(self):
        with self.assertRaises(ValueError): self.edit('replace',1,text='اردو',size=12)
    def test_move(self):
        b=self.edit('move',1,x=160,y=320)
        with fitz.open(stream=b,filetype='pdf') as d:
            matches=[s for s in editor.blocks(d[0]) if s['text']=='Microsoft Excel']
            self.assertEqual(len(matches),2)
            self.assertTrue(any(abs(s['origin'][0]-160)<.01 and abs(s['origin'][1]-320)<.01 for s in matches))
            self.assertTrue(any(abs(s['origin'][1]-175)<.01 for s in matches))
            self.assertIn('Practice exercise',d[0].get_text());self.assertEqual(len(d[0].get_drawings()),1)
        with fitz.open(stream=b,filetype='pdf') as a,fitz.open(stream=self.pdf,filetype='pdf') as z:
            self.assertEqual(a[1].get_pixmap().samples,z[1].get_pixmap().samples)
    def test_move_overlap(self):
        with self.assertRaisesRegex(ValueError,'overlap'): self.edit('move',1,x=40,y=135)
    def test_move_outside(self):
        with self.assertRaisesRegex(ValueError,'beyond'): self.edit('move',1,x=490,y=390)
    def test_move_same_location(self):
        self.assertEqual(self.edit('move',1,x=40,y=100),self.pdf)
    def test_other_page_same_pixels(self):
        b=self.edit('delete',1)
        with fitz.open(stream=b,filetype='pdf') as after,fitz.open(stream=self.pdf,filetype='pdf') as before:
            self.assertEqual(after[1].get_pixmap().samples,before[1].get_pixmap().samples)
if __name__=='__main__':unittest.main(verbosity=2)
