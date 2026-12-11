const tool=document.querySelector('.workspace').dataset.tool;
const main=document.getElementById('work'),status=document.getElementById('status'),result=document.getElementById('result');
const by=id=>document.getElementById(id);
const fail=message=>{throw Error(message)};
const esc=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const loadScript=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/vendor/'+src;s.onload=resolve;s.onerror=()=>reject(Error('The conversion library could not load. Refresh the page.'));document.head.append(s)});
function save(data,name,type='application/octet-stream'){
 const blob=data instanceof Blob?data:new Blob([data],{type});const url=URL.createObjectURL(blob);
 const link=document.createElement('a');link.href=url;link.download=name;link.className='btn';link.textContent='Download '+name;result.append(link);link.click();
}
function reset(){for(const a of result.querySelectorAll('a'))URL.revokeObjectURL(a.href);for(const im of result.querySelectorAll('img'))URL.revokeObjectURL(im.src);result.replaceChildren();status.textContent='';}
const existing={'merge-pdf':'merge','image-editor':'image','inpage-to-word':'word'};
if(existing[tool])by(existing[tool]).hidden=false;
if(tool==='inpage-to-word'){
 let readId=0,loading=false,sourceName='urdu-document';
 const field=by('urdu'),button=by('wordSave'),msg=by('wordStatus');
 const font=document.createElement('label');font.textContent='Word font (must be installed on your computer) ';const select=document.createElement('select');for(const name of ['Jameel Noori Nastaleeq','Noto Nastaliq Urdu','Arial']){const o=document.createElement('option');o.value=o.textContent=name;select.append(o);}font.append(select);button.before(font);
 const sync=()=>button.disabled=loading||!field.value.trim();field.addEventListener('input',sync);sync();
 by('textfile').onchange=async e=>{const job=++readId,f=e.target.files[0];field.value='';reset();loading=!!f;sync();msg.textContent=f?'Reading original file…':'';if(!f)return;
 try{if(f.size>50*1024*1024)fail('This reader supports up to 50 MB.');const data=new Uint8Array(await f.arrayBuffer());let text,detail;
 if(f.name.toLowerCase().endsWith('.inp')){if(!window.CFB)await loadScript('cfb.min.js');const pkg=await import('/vendor/inpage/index.js');const c=CFB.read(data,{type:'array'});const name=['InPage300','InPage200','InPage100'].find(n=>CFB.find(c,'/'+n));if(!name)fail('Unsupported INP structure. Export Unicode text from InPage and open that file here.');const bytes=new Uint8Array(CFB.find(c,'/'+name).content);const decoded=name==='InPage300'?pkg.decodeV3(bytes):pkg.decodeV1V2(bytes);text=decoded.paragraphs.map(p=>p===pkg.PAGE_BREAK_MARKER?'[[PAGE BREAK]]':p).join('\n');detail=name+' stream read. Review recovered text against original. Pictures, styles and exact layout are not recovered; legacy decoding can miss or change words.';}
 else{const enc=data[0]===255&&data[1]===254?'utf-16le':data[0]===254&&data[1]===255?'utf-16be':'utf-8';text=new TextDecoder(enc,{fatal:true}).decode(data);if(text.includes('\u0000'))fail('Not a Unicode text file.');detail='Unicode text read. Review before exporting.';}
 if(!text.replaceAll('[[PAGE BREAK]]','').trim())fail('No readable text was found.');if(job===readId){sourceName=f.name.replace(/\.[^.]+$/,'');field.value=text;msg.textContent=detail;}
 }catch(e){if(job===readId)msg.textContent='Import failed: '+e.message;}finally{if(job===readId){loading=false;sync();}}};
 button.onclick=async()=>{if(loading||!field.value.trim())return;button.disabled=true;try{const zip=await JSZip.loadAsync(await makeWord(''));const paras=field.value.split(/\r\n|\r|\n/).map(line=>line==='[[PAGE BREAK]]'?'<w:p><w:r><w:br w:type="page"/></w:r></w:p>':'<w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="'+esc(select.value)+'" w:hAnsi="'+esc(select.value)+'" w:cs="'+esc(select.value)+'"/><w:rtl/><w:lang w:bidi="ur-PK"/></w:rPr><w:t xml:space="preserve">'+esc(line).replace(/\t/g,'</w:t><w:tab/><w:t xml:space="preserve">')+'</w:t></w:r></w:p>').join('');zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paras+'<w:sectPr/></w:body></w:document>');reset();save(await zip.generateAsync({type:'uint8array'}),sourceName+'.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document');msg.textContent='Editable Word text exported. Compare with original; exact layout and images not included.';}catch(e){msg.textContent='Export failed: '+e.message;}finally{sync();}};

}
const choices=(id,title,options)=>'<label>'+title+'<select id="'+id+'">'+options.map(([val,text])=>'<option value="'+val+'">'+text+'</option>').join('')+'</select></label>';
const input=(id,title,value='',type='text')=>'<label>'+title+'<input id="'+id+'" type="'+type+'" value="'+value+'"></label>';
const pos=choices('position','Placement',[['bottom-right','Bottom right'],['bottom-left','Bottom left'],['center','Centre'],['top-left','Top left'],['top-right','Top right']]);
const pageNumber=input('page','Page number',1,'number');
const opts={
 'split-pdf':input('range','Pages to extract (for example 1-3, 5). Leave blank for a ZIP of separate pages.'),
 'compress-pdf':choices('quality','Compression',[['0.68','Balanced'],['0.43','Smaller file'],['0.85','Higher quality']])+'<p>Creates image-only pages. Selectable text, links and forms are lost in the compressed copy.</p>',
 'sign-pdf':pageNumber+pos+'<label>Draw your signature<canvas id="sign" width="660" height="170" class="signbox"></canvas></label><button type="button" id="clearSign">Clear signature</button><p>Places a visible signature mark. This does not create a cryptographic digital signature.</p>',
 'edit-pdf':pageNumber+input('stamp','Text to add')+pos+'<p>Adds a new text layer. Existing text stays in place.</p>',
 'watermark-pdf':input('stamp','Watermark text','DRAFT'),
 'rotate-pdf':choices('angle','Clockwise rotation',[[90,'90°'],[180,'180°'],[270,'270°']]),
 'blur-to-hd':choices('strength','Sharpening',[['0.45','Natural'],['0.8','Strong']])+'<p>Enlarges each dimension 2× and sharpens edges. Fine details missing from the original cannot be recovered.</p>',
 'pdf-to-word':choices('layout','Text layout',[['auto','Automatic columns'],['two','Two columns (exam papers)'],['single','Single column'],['source','Original PDF text order']])+'<p>Editable text only. Review recovered text before downloading. Scanned pages need OCR; images and exact formatting are not included.</p>',
 'pdf-to-excel':'<p>Writes one worksheet per page. Text blocks become cells. Check column alignment before using the workbook.</p>',
 'pdf-to-powerpoint':'<p>Each slide contains a page image. Text remains part of that image.</p>',
 'word-to-pdf':'<p>Exports the document’s text and tables. Pictures and original page formatting are omitted. Select Save as PDF in the print dialog.</p>',
 'powerpoint-to-pdf':'<p>Exports slide text in reading order. Images and slide artwork are omitted. Select Save as PDF in the print dialog.</p>',
 'excel-to-pdf':'<p>Exports worksheet values as printable tables. In the print dialog, select Save as PDF.</p>',
 'excel-to-word':'<p>Includes all worksheets as editable tables. Charts, formulas and cell styling are not transferred.</p>'
};
const mimes={'blur-to-hd':'image/jpeg,image/png,image/webp','jpg-to-pdf':'image/jpeg,image/png,image/webp','excel-to-word':'.xlsx,.xls,.csv','excel-to-pdf':'.xlsx,.xls,.csv','word-to-pdf':'.docx','powerpoint-to-pdf':'.pptx'};
if(tool==='inpage-older-version'){
 main.innerHTML='<p class="warning">Native INP downgrading is unavailable. A text-only transfer can help if you can reopen the content in your older InPage installation.</p><p>Open your source in the InPage reader, review the recovered text, then test a short paragraph in your target version. Page frames, fonts and images must be recreated.</p><a class="btn" href="/tools/inpage-to-word/">Extract InPage text</a>';
 }else if(tool==='cdr-older-version'){
 const versionOptions=[
  [25,'CorelDRAW 2024 (V25)'],[24,'CorelDRAW 2023 / 2022 (V24)'],[23,'CorelDRAW 2021 (V23)'],
  [22,'CorelDRAW 2020 (V22)'],[21,'CorelDRAW 2019 (V21)'],[20,'CorelDRAW 2018 (V20)'],
  [19,'CorelDRAW 2017 (V19)'],[18,'CorelDRAW X8 (V18)'],[17,'CorelDRAW X7 (V17)'],
  [16,'CorelDRAW X6 (V16)'],[15,'CorelDRAW X5 (V15)'],[14,'CorelDRAW X4 (V14)'],
  [13,'CorelDRAW X3 (V13)'],[12,'CorelDRAW 12 (V12)'],[11,'CorelDRAW 11 (V11)'],
  [10,'CorelDRAW 10 (V10)'],[9,'CorelDRAW 9 (V9)'],[8,'CorelDRAW 8 (V8)'],
  [7,'CorelDRAW 7 (V7)'],[6,'CorelDRAW 6 (V6)'],[5,'CorelDRAW 5 (V5)']
 ];
 main.innerHTML='<label class="filepick">Choose your CDR file (.cdr)<input id="cdrFile" type="file" accept=".cdr,application/octet-stream"></label><p id="cdrFileInfo" class="note">No CDR file selected yet.</p><p class="warning"><strong>Native CDR conversion:</strong> the website does not fabricate or repackage CDR files. It prepares a macro that asks the installed CorelDRAW application to save a genuine native .CDR copy. CorelDRAW must be installed on Windows, and the target version cannot be newer than the installed CorelDRAW version. Keep the original file as a backup and inspect the converted copy for changed effects, fonts and layout.</p>'+choices('target','Save as CorelDRAW version',versionOptions)+'<button id="macro" class="primary" disabled>Prepare native CDR conversion macro (.BAS)</button><ol><li>Select the source CDR file here. The browser only reads its filename and size; the file is not uploaded.</li><li>Open that same source file in CorelDRAW on Windows and save the original first.</li><li>Download the BAS macro, open the CorelDRAW VBA editor, import the BAS file and run <strong>SaveOlderCopy</strong>.</li><li>The macro creates a separate native CDR file beside the original. Open the new copy in the target version to verify it.</li></ol><p class="note">Available file-format targets: CorelDRAW 2024 back to CorelDRAW 5, including 2021, 2020, 2019, X8, X7, X6, X5, X4 and X3. The SDK exposes one major version 24 target for 2022/2023; minor-release compatibility must be checked in CorelDRAW.</p>';
 let selectedCdr=null;
 by('cdrFile').onchange=e=>{reset();selectedCdr=e.target.files?.[0]||null;const info=by('cdrFileInfo');if(!selectedCdr){info.textContent='No CDR file selected yet.';by('macro').disabled=true;return;}if(!selectedCdr.name.toLowerCase().endsWith('.cdr')){selectedCdr=null;info.textContent='Please choose a .CDR file.';by('macro').disabled=true;return;}info.textContent='Selected locally: '+selectedCdr.name+' · '+(selectedCdr.size/1024/1024).toFixed(2)+' MB. File remains on this device.';by('macro').disabled=false;};
 by('macro').onclick=()=>{if(!selectedCdr){status.textContent='Choose a CDR file first.';return;}reset();const versionNumber=Number(by('target').value),version=by('target').selectedOptions[0].textContent,expected=selectedCdr.name.replace(/"/g,'""'),prefix='Waseem-'+version.replace(/[^A-Za-z0-9]+/g,'-')+'-';
 const code=['Attribute VB_Name = "WaseemSaveNativeCDR"','Option Explicit','','Public Sub SaveOlderCopy()','  On Error GoTo Failed','  If Documents.Count = 0 Then','    MsgBox "Open the selected CDR file in CorelDRAW first."','    Exit Sub','  End If','  Dim src As Document, opt As StructSaveAsOptions, target As String','  Set src = ActiveDocument','  If StrComp(src.FileName, "'+expected+'", vbTextCompare) <> 0 Then','    MsgBox "The active document is not the selected file: '+expected+'"','    Exit Sub','  End If','  If src.FilePath = "" Then','    MsgBox "Save the original CDR file first, then run this macro again."','    Exit Sub','  End If','  If src.Dirty Then', '    MsgBox "Save your original intentionally before converting. No source changes were saved."', '    Exit Sub', '  End If','  target = src.FilePath & IIf(Right(src.FilePath, 1) = "\\", "", "\\") & "'+prefix+'" & src.FileName','  If Dir(target) <> "" Then','    MsgBox "A converted copy already exists. Rename it before trying again."','    Exit Sub','  End If','  Set opt = Application.CreateStructSaveAsOptions','  opt.Filter = cdrCDR','  opt.Version = '+versionNumber,'  opt.Overwrite = False','  src.SaveAs target, opt','  MsgBox "Native CDR copy created: " & target & vbCrLf & "Open it in the target CorelDRAW version and verify the layout."','  Exit Sub','','Failed:','  MsgBox "CorelDRAW could not save this version. Check the installed version and compatibility. Details: " & Err.Description','End Sub'].join('\r\n');
 save(code,'Waseem_CDR_'+version.replace(/[^A-Za-z0-9]+/g,'_')+'.bas','text/plain');status.textContent='Macro prepared for '+selectedCdr.name+'. Run it in CorelDRAW to create the native CDR copy.';};
}else if(!existing[tool]){
 main.innerHTML='<label class="filepick">Choose '+(tool==='jpg-to-pdf'?'images':'a file')+'<input id="source" type="file" accept="'+(mimes[tool]||'.pdf')+'" '+(tool==='jpg-to-pdf'?'multiple':'')+'></label>'+(opts[tool]||'')+'<button class="primary" id="run">'+(tool==='blur-to-hd'?'Enhance image':tool.startsWith('split')?'Split PDF':'Process file')+'</button>';
 if(by('sign'))setupSignature();
 by('source').onchange=reset;
 by('run').onclick=async()=>{reset();const files=[...by('source').files];if(!files.length){status.textContent='Choose a file first.';return;}by('run').disabled=true;by('source').disabled=true;status.textContent='Processing on your device…';
 try{await convert(files);status.textContent='Ready. Your result is below.';}catch(e){status.textContent=e.message||'Could not read this file. Check the format and try again.';}finally{by('run').disabled=false;by('source').disabled=false;}};
}
let signed=false;
function setupSignature(){
 const c=by('sign'),ctx=c.getContext('2d');ctx.lineWidth=3;ctx.lineCap='round';let drawing=false;
 function xy(e){const r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];}
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drawing=true;ctx.beginPath();ctx.moveTo(...xy(e));};
 c.onpointermove=e=>{if(drawing){ctx.lineTo(...xy(e));ctx.stroke();signed=true;}};
 c.onpointerup=c.onpointercancel=()=>{drawing=false;};by('clearSign').onclick=()=>{ctx.clearRect(0,0,c.width,c.height);signed=false;};
}
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const blobOf=(c,type='image/png',q)=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Image export failed.')),type,q));
async function loadPDF(bytes){
 const lib=await import('/vendor/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';
 return lib.getDocument({data:bytes,cMapUrl:'/vendor/cmaps/',cMapPacked:true,standardFontDataUrl:'/vendor/standard_fonts/',wasmUrl:'/vendor/wasm/',isEvalSupported:false}).promise;
}
async function render(page,scale=1.4){
 const base=page.getViewport({scale:1});const view=page.getViewport({scale:Math.min(scale,3200/Math.max(base.width,base.height))});
 const c=canvas(Math.ceil(view.width),Math.ceil(view.height));await page.render({canvas:c,canvasContext:c.getContext('2d'),viewport:view}).promise;return c;
}
function xmlBody(text){return '<w:p>'+(/[\u0600-\u06ff]/.test(text)?'<w:pPr><w:bidi/></w:pPr>':'')+'<w:r><w:t xml:space="preserve">'+esc(text)+'</w:t></w:r></w:p>';}
async function wordDoc(body){
 const z=await JSZip.loadAsync(await makeWord(''));z.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr/></w:body></w:document>');return z.generateAsync({type:'uint8array'});
}
function xml(text){const x=new DOMParser().parseFromString(text,'application/xml');if(x.getElementsByTagName('parsererror').length)fail('Invalid Office document.');return x;}
const nodes=(x,local)=>[...x.getElementsByTagNameNS('*',local)];
function printDoc(html){
 const frame=document.createElement('iframe');frame.title='Print preview';frame.style='width:100%;height:300px;border:1px solid #ccc';frame.setAttribute('sandbox','allow-same-origin allow-modals');
 frame.srcdoc='<!doctype html><meta charset="utf-8"><style>body{font:13px Arial;padding:16px;color:#222}table{border-collapse:collapse;width:100%}td{border:1px solid #bbb;padding:4px;overflow-wrap:anywhere}section+section{break-before:page}tr{break-inside:avoid}</style>'+html;
 const btn=document.createElement('button');btn.textContent='Print / Save as PDF';btn.disabled=true;frame.onload=()=>btn.disabled=false;btn.onclick=()=>frame.contentWindow.print();result.append(frame,btn);
}
async function outputOffice(file){
 if(tool.startsWith('excel-')){
  if(!window.XLSX)await loadScript('xlsx.full.min.js');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});let chunks=[];
  for(const name of wb.SheetNames){const rows=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:false,defval:''});
   if(tool==='excel-to-word'){chunks.push(xmlBody(name));if(rows.length)chunks.push('<w:tbl><w:tblPr><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4"/>').join('')+'</w:tblBorders></w:tblPr>'+rows.map(r=>'<w:tr>'+(r.length?r:['']).map(v=>'<w:tc>'+xmlBody(v)+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>');}
   else chunks.push('<section><h2>'+esc(name)+'</h2><table>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</table></section>');
  }
  if(tool==='excel-to-word')save(await wordDoc(chunks.join('')),'worksheets.docx');else printDoc(chunks.join(''));return;
 }
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 const texts=el=>nodes(el,'t').map(n=>n.textContent).join('');
 if(tool==='word-to-pdf'){
  const part=zip.file('word/document.xml');if(!part)fail('Choose a DOCX document.');
  const body=nodes(xml(await part.async('string')),'body')[0];const html=[...body.children].map(el=>el.localName==='p'?'<p dir="auto">'+esc(texts(el))+'</p>':el.localName==='tbl'?'<table>'+nodes(el,'tr').map(row=>'<tr>'+[...row.children].filter(c=>c.localName==='tc').map(cell=>'<td>'+esc(texts(cell))+'</td>').join('')+'</tr>').join('')+'</table>':'').join('');
  printDoc(html);
 }else{
  const pres=zip.file('ppt/presentation.xml'),rels=zip.file('ppt/_rels/presentation.xml.rels');if(!pres||!rels)fail('Choose a PPTX presentation.');
  const links=new Map(nodes(xml(await rels.async('string')),'Relationship').map(n=>[n.getAttribute('Id'),n.getAttribute('Target')]));
  const slides=nodes(xml(await pres.async('string')),'sldId');const blocks=[];
  for(const slide of slides){const id=slide.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');const path=new URL(links.get(id),'https://local/ppt/presentation.xml').pathname.slice(1);const part=zip.file(path);if(!part)continue;
   const pars=nodes(xml(await part.async('string')),'p');blocks.push('<section><h2>Slide '+(blocks.length+1)+'</h2>'+pars.map(p=>'<p dir="auto">'+esc(texts(p))+'</p>').join('')+'</section>');}
  if(!blocks.length)fail('No slides found.');printDoc(blocks.join(''));
 }
}
function selectedPages(value,n){
 const out=[];for(const token of value.split(',')){const match=token.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!match)fail('Use page numbers or ranges, such as 1-3, 5.');
 const a=Number(match[1]),b=Number(match[2]||a);if(a<1||b>n||a>b)fail('Page range must be between 1 and '+n+'.');for(let i=a;i<=b;i++)out.push(i-1);}return out;
}
async function convert(files){
 const file=files[0],base=file.name.replace(/\.[^.]+$/,'');
 if(['word-to-pdf','powerpoint-to-pdf','excel-to-pdf','excel-to-word'].includes(tool))return outputOffice(file);
 if(tool==='blur-to-hd'){
  const pic=await createImageBitmap(file);try{
   if(pic.width*pic.height>6000000)fail('For 2× enhancement, choose an image of 6 megapixels or less.');
   const c=canvas(pic.width*2,pic.height*2),ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(pic,0,0,c.width,c.height);
   const im=ctx.getImageData(0,0,c.width,c.height),a=im.data,raw=new Uint8ClampedArray(a),k=Number(by('strength').value),stride=c.width*4;
   for(let y=1;y<c.height-1;y++){if(y%128===0)await new Promise(resolve=>setTimeout(resolve,0));for(let x=1;x<c.width-1;x++){const idx=y*stride+x*4;for(let j=idx;j<idx+3;j++)a[j]=raw[j]+k*(raw[j]-(raw[j-4]+raw[j+4]+raw[j-stride]+raw[j+stride])/4);}}
   ctx.putImageData(im,0,0);const blob=await blobOf(c);const compare=document.createElement('div');compare.className='compare';
   for(const [label,data] of [['Original',file],['Enhanced · '+c.width+' × '+c.height,blob]]){const fig=document.createElement('figure'),im=document.createElement('img'),cap=document.createElement('figcaption');im.src=URL.createObjectURL(data);im.alt=label;cap.textContent=label;fig.append(im,cap);compare.append(fig);}result.append(compare);save(blob,base+'-enhanced.png');
  }finally{pic.close();}return;
 }
 if(tool==='jpg-to-pdf'){
  const doc=await PDFLib.PDFDocument.create();
  for(const f of files){const im=await createImageBitmap(f);try{const c=canvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);const png=await doc.embedPng(await (await blobOf(c)).arrayBuffer());const page=doc.addPage([png.width,png.height]);page.drawImage(png);}finally{im.close();}}
  save(await doc.save(),'images.pdf','application/pdf');return;
 }
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(tool==='pdf-to-word'){
 const doc=await loadPDF(bytes);try{const mod=await import('/pdf-word.mjs');const zip=await JSZip.loadAsync(await makeWord(''));const out=await mod.convertPdfWord(doc,by('layout').value,zip,(n,total)=>status.textContent='Reading page '+n+' of '+total);
 const note=document.createElement('p');note.textContent='PDF text layer: '+out.sourceCount+' non-space characters; DOCX: '+out.outputCount+'. Checks extracted text only, not visually printed words. Images and exact formatting omitted.'+(out.suspect.length?' Warning: unusual font characters on pages '+out.suspect.join(', ')+'.':'');result.append(note);
 const preview=document.createElement('textarea');preview.readOnly=true;preview.rows=14;preview.dir='auto';preview.style.width='100%';preview.setAttribute('aria-label','Recovered text preview');preview.value=out.preview.map(p=>'Page '+p.n+'\n'+p.groups.map(g=>g.join('\n')).join('\n\n')).join('\n\n');result.append(preview);
 const download=document.createElement('button');download.className='primary';download.textContent='Download reviewed editable DOCX';download.onclick=()=>save(out.bytes,base+'.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document');result.append(download);
 }finally{await doc.destroy();}return;
 }
 if(['pdf-to-excel','pdf-to-jpg','pdf-to-powerpoint','compress-pdf'].includes(tool)){
  const doc=await loadPDF(bytes),z=new JSZip(),paragraphs=[],pdf=await PDFLib.PDFDocument.create();let wb,ppt,hasText=false;
  try{
   if(tool==='pdf-to-excel'){if(!window.XLSX)await loadScript('xlsx.full.min.js');wb=XLSX.utils.book_new();}
   if(tool==='pdf-to-powerpoint'){if(!window.PptxGenJS)await loadScript('pptxgen.bundle.js');ppt=new PptxGenJS();ppt.layout='LAYOUT_WIDE';}
   for(let i=1;i<=doc.numPages;i++){status.textContent='Processing page '+i+' of '+doc.numPages;const page=await doc.getPage(i);
    if(tool==='pdf-to-word'||wb){
     const items=(await page.getTextContent()).items,rows=[];let row=[],last;
     for(const item of items){if(!('str' in item))continue;const y=item.transform[5];if(last!==undefined&&Math.abs(last-y)>3&&row.length){rows.push(row);row=[];}if(item.str.trim()){row.push(item.str);hasText=true;}if(item.hasEOL&&row.length){rows.push(row);row=[];}last=y;}
     if(row.length)rows.push(row);if(wb)XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Page '+i);else paragraphs.push(...rows.map(r=>xmlBody(r.join(' '))));
    }else{
     const c=await render(page,tool==='compress-pdf'?1.15:1.65),q=by('quality')?Number(by('quality').value):.9;
     const jpg=await blobOf(c,'image/jpeg',q),data=await jpg.arrayBuffer();
     if(tool==='pdf-to-jpg')z.file('page-'+String(i).padStart(4,'0')+'.jpg',data);
     if(ppt){const scale=Math.min(13.333/c.width,7.5/c.height);const w=c.width*scale,h=c.height*scale;ppt.addSlide().addImage({data:c.toDataURL('image/jpeg',.88),x:(13.333-w)/2,y:(7.5-h)/2,w,h});}
     if(tool==='compress-pdf'){const view=page.getViewport({scale:1});const p=pdf.addPage([view.width,view.height]);p.drawImage(await pdf.embedJpg(data),{width:view.width,height:view.height});}
     c.width=0;
    }page.cleanup();
   }
   if((tool==='pdf-to-word'||wb)&&!hasText)fail('No selectable text was found. This scanned PDF needs OCR.');
   if(wb)save(XLSX.write(wb,{bookType:'xlsx',type:'array'}),base+'.xlsx');
   else if(ppt)save(await ppt.write({outputType:'blob'}),base+'.pptx');
   else if(tool==='pdf-to-word')save(await wordDoc(paragraphs.join('')),base+'.docx');
   else if(tool==='pdf-to-jpg')save(await z.generateAsync({type:'blob'}),base+'-pages.zip');
   else{const out=await pdf.save();if(out.length>=file.size)fail('The original file is already smaller than this compressed copy. Keep the original or try stronger compression.');save(out,base+'-compressed.pdf','application/pdf');}
  }finally{await doc.destroy();}return;
 }
 const doc=await PDFLib.PDFDocument.load(bytes),pages=doc.getPages();
 if(tool==='split-pdf'){
  const range=by('range').value.trim(),z=new JSZip();
  async function take(indices){const output=await PDFLib.PDFDocument.create();for(const p of await output.copyPages(doc,indices))output.addPage(p);return output.save();}
  if(range)save(await take(selectedPages(range,pages.length)),base+'-selected.pdf','application/pdf');
  else{for(let i=0;i<pages.length;i++)z.file('page-'+(i+1)+'.pdf',await take([i]));save(await z.generateAsync({type:'blob'}),base+'-split.zip');}return;
 }
 if(tool==='rotate-pdf'){for(const p of pages)p.setRotation(PDFLib.degrees((p.getRotation().angle+Number(by('angle').value))%360));}
 else{
  const index=by('page')?Number(by('page').value)-1:0;if(!Number.isInteger(index)||!pages[index])fail('Choose a page from 1 to '+pages.length+'.');
  let decal;
  if(tool==='sign-pdf'){if(!signed)fail('Draw your signature first.');decal=by('sign');}
  else{const str=by('stamp').value.trim();if(!str)fail('Enter some text first.');decal=canvas(1,100);let ctx=decal.getContext('2d');ctx.font='52px Arial';decal.width=Math.ceil(ctx.measureText(str).width)+16;ctx=decal.getContext('2d');ctx.font='52px Arial';ctx.fillStyle='#222';ctx.fillText(str,8,68);}
  const image=await doc.embedPng(await (await blobOf(decal)).arrayBuffer());
  for(const p of tool==='watermark-pdf'?pages:[pages[index]]){const {width:w,height:h}=p.getSize();const factor=Math.min(w*(tool==='watermark-pdf'?.55:.32)/image.width,h*.17/image.height);const width=image.width*factor,height=image.height*factor,place=by('position')?.value||'center';const x=place==='center'?(w-width)/2:place.includes('right')?w-width-w*.05:w*.05;const y=place==='center'?(h-height)/2:place.includes('top')?h-height-h*.05:h*.05;p.drawImage(image,{x,y,width,height,opacity:tool==='watermark-pdf'?.3:1});}
 }
 save(await doc.save(),base+'-updated.pdf','application/pdf');
}
