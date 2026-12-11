const $ = id => document.getElementById(id);
function download(data, type, name) {
  const url = URL.createObjectURL(new Blob([data], {type}));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
let files = [], merging = false;
function showQueue() {
  $('queue').replaceChildren();
  files.forEach((file, i) => {
    const row = document.createElement('li');
    row.append(file.name + ' ');
    for (const [label, shift] of [['Up', -1], ['Down', 1], ['Remove', 0]]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.setAttribute('aria-label', label + ' ' + file.name);
      button.disabled = merging || i + shift < 0 || i + shift >= files.length;
      button.onclick = () => {
        if (shift) [files[i], files[i+shift]] = [files[i+shift], files[i]];
        else files.splice(i, 1);
        $('pdfStatus').textContent = ''; showQueue();
      };
      row.append(button);
    }
    $('queue').append(row);
  });
  $('combine').disabled = merging || !files.length;
  $('pdfs').disabled = merging;
}
function add(list) {
  if (merging) return;
  const accepted = Array.from(list).filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  files = files.concat(accepted);
  $('pdfStatus').textContent = accepted.length < list.length ? 'Only PDFs were added.' : '';
  showQueue();
}
$('pdfs').onchange = e => {add(e.target.files); e.target.value = '';};
$('drop').ondragover = e => e.preventDefault();
$('drop').ondrop = e => {e.preventDefault(); add(e.dataTransfer.files);};
async function mergePdfFiles(inputs, progress) {
  const output = await PDFLib.PDFDocument.create();
  for (const [i, file] of inputs.entries()) {
    progress(i, file);
    const source = await PDFLib.PDFDocument.load(await file.arrayBuffer());
    for (const page of await output.copyPages(source, source.getPageIndices())) output.addPage(page);
  }
  return output.save();
}
$('combine').onclick = async () => {
  merging = true; showQueue(); let current = '';
  try {
    const bytes = await mergePdfFiles(files, (i, file) => {
      current = file.name; $('pdfStatus').textContent = 'Reading ' + (i + 1) + ' of ' + files.length;
    });
    download(bytes, 'application/pdf', 'waseem-merged.pdf');
    $('pdfStatus').textContent = 'Merged ' + files.length + ' files. Your download is ready.';
  } catch { $('pdfStatus').textContent = 'Merge failed near ' + current + '. Check for password protection, damaged PDFs or low device memory.'; }
  finally {merging = false; showQueue();}
};
let photo, turns = 0, photoRequest = 0;
function draw() {
  const canvas = $('canvas'), width = Number($('width').value);
  if (!photo || !Number.isInteger(width) || width < 1) return false;
  const height = Math.max(1, Math.round(width * (turns % 2 ? photo.width/photo.height : photo.height/photo.width)));
  if (width > 16384 || height > 16384 || width * height > 32000000) {
    $('imStatus').textContent = 'Reduce the width for this image size.'; return false;
  }
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.translate(width/2,height/2); ctx.rotate(turns*Math.PI/2);
  const w = turns % 2 ? height : width, h = turns % 2 ? width : height;
  ctx.filter = 'brightness(' + $('light').value + '%)';
  ctx.drawImage(photo,-w/2,-h/2,w,h);
  canvas.hidden = false; $('imStatus').textContent = ''; return true;
}
$('photo').onchange = async e => {
  const sequence = ++photoRequest, file = e.target.files[0];
  $('editor').disabled = true; $('canvas').hidden = true; photo = null;
  if (!file) return;
  try {
    const loaded = await createImageBitmap(file);
    if (sequence !== photoRequest) {loaded.close();return;}
    photo = loaded; turns = 0; $('light').value = 100; $('width').value = photo.width;
    $('editor').disabled = false; draw();
  } catch {if (sequence === photoRequest) $('imStatus').textContent = 'Choose a readable PNG, JPEG or WebP image.';}
};
$('rotate').onclick = () => {if (draw()) {turns = (turns+1)%4; $('width').value = $('canvas').height; draw();}};
$('width').oninput = $('light').oninput = draw;
$('saveImage').onclick = () => {if (draw()) $('canvas').toBlob(blob => {
  if (blob) download(blob,'image/png','edited-image.png');
  else $('imStatus').textContent = 'Image export failed. Try a smaller width.';
});};
$('textfile').onchange = async e => {
  try {
    const bytes = new Uint8Array(await e.target.files[0].arrayBuffer());
    const enc = bytes[0]===255 && bytes[1]===254 ? 'utf-16le' : bytes[0]===254 && bytes[1]===255 ? 'utf-16be' : 'utf-8';
    const content = new TextDecoder(enc,{fatal:true}).decode(bytes);
    if (content.includes('\u0000')) throw Error();
    $('urdu').value = content; $('wordStatus').textContent = 'Review the text before downloading.';
  } catch { $('wordStatus').textContent = 'Use Unicode text saved as UTF-8 or UTF-16 with a byte-order mark, or paste the text.'; }
};
async function makeWord(text) {
  const zip = new JSZip();
  const escape = value => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const paragraphs = text.split(/\r\n|\r|\n/).map(line => '<w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rtl/><w:lang w:bidi="ur-PK"/></w:rPr><w:t xml:space="preserve">'+escape(line)+'</w:t></w:r></w:p>').join('');
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'<w:sectPr/></w:body></w:document>');
  return zip.generateAsync({type:'uint8array'});
}
$('wordSave').onclick = async () => {
  if (!$('urdu').value.trim()) {$('wordStatus').textContent = 'Add document text first.';return;}
  try {download(await makeWord($('urdu').value),'application/vnd.openxmlformats-officedocument.wordprocessingml.document','urdu-document.docx'); $('wordStatus').textContent = 'Your Word document is ready.';}
  catch {$('wordStatus').textContent = 'Word export failed. Please try again.';}
};
