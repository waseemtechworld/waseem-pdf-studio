const $ = id => document.getElementById(id);
const status = $('editorStatus');
const state = {
  file: null, bytes: null, pdf: null, pdfjs: null, order: [], page: 0, scale: 1,
  mode: 'select', selected: null, edits: new Map(), rotations: new Map(),
  pendingImage: null, rectStart: null, loading: false, viewport: null,
  ocrHits: new Map(), nativeTextCounts: new Map(), ocrModePages: new Set()
};
const say = message => { status.textContent = message; };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

async function loadPdf(bytes) {
  const pdfjs = await import('/vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({
    data: bytes.slice(), cMapUrl: '/vendor/cmaps/', cMapPacked: true,
    standardFontDataUrl: '/vendor/standard_fonts/', wasmUrl: '/vendor/wasm/',
    isEvalSupported: false
  }).promise;
  return { pdfjs, doc };
}
function pageOriginalIndex() { return state.order[state.page]; }
function pageEdits(index) {
  if (!state.edits.has(index)) state.edits.set(index, []);
  return state.edits.get(index);
}
function updateNav() {
  const count = state.order.length;
  $('pageNumber').textContent = count ? state.page + 1 : '–';
  $('pageCount').textContent = count;
  $('prevPage').disabled = state.page <= 0;
  $('nextPage').disabled = state.page >= count - 1;
  $('moveUp').disabled = state.page <= 0;
  $('moveDown').disabled = state.page >= count - 1;
  $('deletePage').disabled = count <= 1;
  $('downloadPdf').disabled = !count;
  $('zoomLabel').textContent = Math.round(state.scale * 100) + '%';
}
function setMode(mode) {
  state.mode = mode;
  state.rectStart = null;
  state.selected = null;
  document.querySelectorAll('.text-hit.selected').forEach(el => el.classList.remove('selected'));
  document.querySelectorAll('[data-mode]').forEach(button => button.classList.toggle('active', button.dataset.mode === mode));
  $('applyText').disabled = true;
  $('eraseText').disabled = true;
  const instruction = mode === 'select'
    ? 'Select a highlighted word or text block. Scanned pages need OCR first.'
    : mode === 'addtext'
      ? 'Type your text, then click once at the position where it should appear.'
      : mode === 'image'
        ? 'Choose an image or signature, then click once where it should appear.'
        : 'Click twice on the PDF to draw a rectangle.';
  document.querySelectorAll('.text-hit').forEach(el => { el.style.pointerEvents = mode === 'select' ? 'auto' : 'none'; });
  $('canvasInstruction').textContent = instruction;
  if (mode === 'select') say(instruction);
}

document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
$('quickAddText').addEventListener('click', () => { setMode('addtext'); $('editText').focus(); });
$('quickAddImage').addEventListener('click', () => $('imageFile').click());
$('changePdfFile').addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (!file) return;
  const transfer = new DataTransfer(); transfer.items.add(file);
  $('pdfFile').files = transfer.files;
  $('pdfFile').dispatchEvent(new Event('change'));
});

$('pdfFile').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 50 * 1024 * 1024) { say('For reliability, choose a PDF under 50 MB.'); return; }
  state.loading = true; say('Opening PDF…');
  try {
    state.file = file;
    state.bytes = new Uint8Array(await file.arrayBuffer());
    const loaded = await loadPdf(state.bytes);
    state.pdf = loaded.doc; state.pdfjs = loaded.pdfjs;
    state.order = Array.from({ length: state.pdf.numPages }, (_, index) => index);
    state.page = 0; state.rectStart=null; state.pendingImage=null; state.edits.clear(); state.rotations.clear(); state.ocrHits.clear(); state.nativeTextCounts.clear(); state.ocrModePages.clear();
    $('fileName').textContent = file.name;
    $('editorLayout').hidden = false;
    setMode('select');
    await renderPage();
    await loadFormFields();
    say('PDF ready. Select text, add content or run OCR for scanned pages.');
  } catch (error) {
    say('Could not open this PDF. It may be damaged or password-protected. ' + error.message);
  } finally { state.loading = false; }
});

function appendTextHit({ text, box, viewport, source = 'pdf', confidence = null }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-hit' + (source === 'ocr' ? ' ocr-hit' : '');
  button.textContent = text;
  button.title = (source === 'ocr' ? 'OCR word' : 'Select text') + ': ' + text + (confidence == null ? '' : ` · ${Math.round(confidence)}% confidence`);
  Object.assign(button.style, {
    left: box.x + 'px', top: box.y + 'px', width: Math.max(5, box.w) + 'px',
    height: Math.max(7, box.h) + 'px', pointerEvents: state.mode === 'select' ? 'auto' : 'none'
  });
  button.addEventListener('click', event => {
    if (state.mode !== 'select') return;
    event.preventDefault(); event.stopPropagation();
    selectText(text, box, viewport, source, button);
  });
  $('textLayer').append(button);
}
function pdfRectFromViewportBox(viewport, box) {
  const a = viewport.convertToPdfPoint(box.x, box.y);
  const b = viewport.convertToPdfPoint(box.x + box.w, box.y + box.h);
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}
function viewportBoxFromPdfRect(viewport, rect) {
  const a = viewport.convertToViewportPoint(rect.x, rect.y + rect.h);
  const b = viewport.convertToViewportPoint(rect.x + rect.w, rect.y);
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}

async function renderPage() {
  if (!state.pdf) return;
  clearSelection();
  updateNav();
  const original = pageOriginalIndex();
  const page = await state.pdf.getPage(original + 1);
  const rotation = (page.rotate + (state.rotations.get(original) || 0)) % 360;
  const viewport = page.getViewport({ scale: state.scale, rotation });
  const canvas = $('pdfCanvas'), context = canvas.getContext('2d');
  const dpi = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
  state.dpi = dpi;
  canvas.width = Math.ceil(viewport.width*dpi); canvas.height = Math.ceil(viewport.height*dpi);
  canvas.style.width = viewport.width + 'px'; canvas.style.height = viewport.height + 'px';
  $('pageWrap').style.width = viewport.width + 'px'; $('pageWrap').style.height = viewport.height + 'px';
  $('textLayer').style.width = viewport.width + 'px'; $('textLayer').style.height = viewport.height + 'px';
  $('textLayer').replaceChildren();
  const preview = $('editPreview');
  preview.width = canvas.width; preview.height = canvas.height;
  preview.style.width = viewport.width + 'px'; preview.style.height = viewport.height + 'px';
  state.viewport = viewport;
  await page.render({ canvasContext: context, viewport, transform:[dpi,0,0,dpi,0,0] }).promise;

  const content = await page.getTextContent();
  const nativeItems = content.items.filter(item => item.str?.trim());
  state.nativeTextCounts.set(original, nativeItems.length);
  const ocrHits = state.ocrHits.get(original) || [];
  // When OCR selection is active, show OCR word boxes instead of the native text hit layer.
  // This avoids duplicate/overlapping click targets on PDFs that already contain hidden text.
  if (state.ocrModePages.has(original) && ocrHits.length) {
    for (const hit of ocrHits) {
      appendTextHit({ text: hit.text, box: viewportBoxFromPdfRect(viewport, hit.rect), viewport, source: 'ocr', confidence: hit.confidence });
    }
  } else {
    for (const item of nativeItems) {
      const transform = state.pdfjs.Util.transform(viewport.transform, item.transform);
      const height = Math.max(8, Math.hypot(transform[2], transform[3]));
      const width = Math.max(6, item.width * viewport.scale);
      const box = { x: transform[4], y: transform[5] - height, w: width, h: height * 1.25 };
      appendTextHit({ text: item.str, box, viewport, source: 'pdf' });
    }
  }
  $('pageWrap').onclick = event => handlePageClick(event, viewport);
  updateNav();
  await drawEditPreview(viewport);
}

async function drawEditPreview(viewport = state.viewport) {
  const canvas = $('editPreview');
  if (!canvas || !viewport) return;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  const edits = state.edits.get(pageOriginalIndex()) || [];
  const matrix = viewport.transform;
  context.save(); context.scale(state.dpi||1,state.dpi||1); context.transform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
  for (const edit of edits) {
    if (edit.type === 'rect') { context.fillStyle = edit.color; context.fillRect(edit.x, edit.y, edit.w, edit.h); continue; }
    if (edit.type === 'cover' || edit.type === 'replace') {
      context.fillStyle = edit.cover;
      context.fillRect(edit.rect.x, edit.rect.y, edit.rect.w, edit.rect.h);
      if (edit.type === 'cover') continue;
      const fit = Math.min(1,edit.rect.w / edit.w, edit.rect.h / edit.h);
      const width = edit.w * fit, height = edit.h * fit;
      const image = await createImageBitmap(new Blob([edit.image], { type: 'image/png' }));
      context.save(); context.translate(edit.x, edit.y + Math.max(0, edit.rect.h - height) + height);
      context.scale(1, -1); context.drawImage(image, 0, 0, width, height); context.restore(); image.close?.();
      continue;
    }
    if (edit.type === 'text') {
      context.save(); context.translate(edit.x,edit.y); context.scale(1,-1); context.font=edit.size+'px Arial, sans-serif'; context.fillStyle=edit.color; context.textBaseline='alphabetic'; edit.lines.forEach((line,i)=>context.fillText(line,0,i*edit.size*1.25)); context.restore(); continue;
    }
    if (edit.type === 'image') {
      const image = await createImageBitmap(new Blob([edit.image], { type: 'image/png' }));
      context.save(); context.translate(edit.x, edit.y + edit.h); context.scale(1, -1);
      context.drawImage(image, 0, 0, edit.w, edit.h); context.restore(); image.close?.();
    }
  }
  context.restore();
}

function selectText(text, box, viewport, source, element) {
  state.selected = { text, box, viewport, source };
  $('editText').value = text;
  $('applyText').disabled = false; $('eraseText').disabled = false;
  document.querySelectorAll('.text-hit.selected').forEach(el => el.classList.remove('selected'));
  element?.classList.add('selected');
  say((source === 'ocr' ? 'OCR word selected' : 'PDF text selected') + '. Edit it in the left panel, then choose Replace selected text.');
}
function canvasText(text, fontSize, color, maxWidth) {
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
  context.font = `${fontSize}px Arial, sans-serif`;
  const lines = [];
  for (const raw of String(text).split('\n')) {
    let line = '';
    for (const word of raw.split(/\s+/)) {
      const test = line ? line + ' ' + word : word;
      if (context.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
      else line = test;
    }
    lines.push(line);
  }
  const lineHeight = fontSize * 1.35;
  canvas.width = Math.max(1, Math.ceil(Math.max(...lines.map(line => context.measureText(line).width), fontSize)));
  canvas.height = Math.max(1, Math.ceil(lines.length * lineHeight + fontSize * 0.5));
  context.font = `${fontSize}px Arial, sans-serif`; context.fillStyle = color; context.textBaseline = 'top';
  const rtl = /[\u0600-\u06ff]/.test(text);
  context.direction = rtl ? 'rtl' : 'ltr'; context.textAlign = rtl ? 'right' : 'left';
  lines.forEach((line, index) => context.fillText(line, rtl ? canvas.width : 0, index * lineHeight));
  return canvas;
}
function pdfBox(viewport, box) { return pdfRectFromViewportBox(viewport, box); }
function clearSelection() {
  state.selected = null; $('applyText').disabled = true; $('eraseText').disabled = true;
  document.querySelectorAll('.text-hit.selected').forEach(el => el.classList.remove('selected'));
}

$('applyText').onclick = async () => {
  if (!state.selected) return;
  const text = $('editText').value.trim();
  if (!text) { say('Enter replacement text first.'); return; }
  const { box, viewport } = state.selected;
  const pdfRect = pdfBox(viewport, box);
  const fontSize = Number($('fontSize').value) || 16;
  const raster = canvasText(text, fontSize*4, $('textColor').value, Math.max(4, Math.floor(pdfRect.w*4)));
  if(raster.width/4>pdfRect.w || raster.height/4>pdfRect.h){say('Replacement does not fit at this font size. No change was applied.');return;}
  const blob = await new Promise(resolve => raster.toBlob(resolve, 'image/png'));
  if (!blob) { say('Could not prepare replacement text.'); return; }
  pageEdits(pageOriginalIndex()).push({
    type: 'replace', rect: pdfRect, cover: $('coverColor').value,
    image: new Uint8Array(await blob.arrayBuffer()), w: raster.width/4, h: raster.height/4,
    x: pdfRect.x, y: pdfRect.y
  });
  await drawEditPreview(viewport);
  clearSelection();
  say('Replacement is visible on this page. Download the edited PDF to save the visible change. The original embedded text data is not rewritten.');
};
$('eraseText').onclick = async () => {
  if (!state.selected) return;
  const { box, viewport } = state.selected;
  pageEdits(pageOriginalIndex()).push({ type: 'cover', rect: pdfBox(viewport, box), cover: $('coverColor').value });
  await drawEditPreview(viewport); clearSelection();
  say('Selected text is covered in the preview. Download the edited PDF to save it.');
};

async function handlePageClick(event, viewport) {
  const rect = $('pageWrap').getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  const point = viewport.convertToPdfPoint(x, y);
  if (state.mode === 'addtext') {
    if (state.placing) return;
    state.placing=true;
    try {
    const text = $('editText').value.trim();
    if (!text) { say('Type text in the left panel first.'); $('editText').focus(); return; }
    const fontSize = clamp(Number($('fontSize').value)||16,6,96);
    if(viewport.rotation%360){say('Return the page to its original orientation before adding text.');return;}
    const lines=text.split(/\r?\n/), color=$('textColor').value;
    const metricDoc=await PDFLib.PDFDocument.create(); const font=await metricDoc.embedFont(PDFLib.StandardFonts.Helvetica);
    let native=true; try{lines.forEach(line=>font.encodeText(line));}catch{native=false;}
    const [left,bottom,right,top]=viewport.viewBox;
    const available=right-point[0];
    if(native){
      const width=Math.max(...lines.map(line=>font.widthOfTextAtSize(line,fontSize)));
      const y=point[1]-font.heightAtSize(fontSize,{descender:false});
      if(width>available||y-(lines.length-1)*fontSize*1.25-fontSize*.25<bottom){say('Text does not fit at this size. Move to a larger area or reduce the font size.');return;}
      pageEdits(pageOriginalIndex()).push({type:'text',lines,size:fontSize,color,x:point[0],y});
    }else{
      const raster=canvasText(text,fontSize*4,color,Math.max(1,Math.floor(available*4)));
      const w=raster.width/4,h=raster.height/4;
      if(w>available||point[1]-h<bottom){say('Text does not fit in this area.');return;}
      const blob=await new Promise(resolve=>raster.toBlob(resolve,'image/png'));if(!blob){say('Could not prepare text.');return;}
      pageEdits(pageOriginalIndex()).push({type:'image',image:new Uint8Array(await blob.arrayBuffer()),w,h,x:point[0],y:point[1]-h});
    }
    setMode('select');
    await drawEditPreview(viewport);
    $('editText').value = '';
    say('Text added once. Add Text mode has been turned off to prevent accidental duplicate placements.');
    } catch(error) { say('Could not add text: '+error.message); } finally { state.placing=false; }
  } else if (state.mode === 'image') {
    if (!state.pendingImage) { say('Choose an image first.'); return; }
    const image = state.pendingImage, factor = Math.min(1, 420 / Math.max(image.w, image.h));
    const width = image.w * factor, height = image.h * factor;
    pageEdits(pageOriginalIndex()).push({ type: 'image', image: image.bytes, w: width, h: height, x: point[0] - width / 2, y: point[1] - height / 2 });
    state.pendingImage = null; await drawEditPreview(viewport); setMode('select');
    say('Image added once. Select mode is active.');
  } else if (state.mode === 'rect') {
    if (!state.rectStart) { state.rectStart = { x: point[0], y: point[1] }; say('Click again to set the opposite corner.'); }
    else {
      const start = state.rectStart;
      pageEdits(pageOriginalIndex()).push({ type: 'rect', x: Math.min(start.x, point[0]), y: Math.min(start.y, point[1]), w: Math.abs(point[0] - start.x), h: Math.abs(point[1] - start.y), color: $('shapeColor').value });
      state.rectStart = null; await drawEditPreview(viewport); setMode('select'); say('Shape added. Select mode is active.');
    }
  }
}

$('imageFile').addEventListener('change', async event => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const bitmap = await createImageBitmap(file), max = 1200, scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    state.pendingImage = { bytes: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height };
    setMode('image'); say('Image ready. Click once on the PDF page to place it.');
  } catch { say('Could not read that image.'); }
});

$('undoEdit').onclick=async()=>{const edits=pageEdits(pageOriginalIndex());if(!edits.length){say('No content edit to undo.');return;}edits.pop();clearSelection();await drawEditPreview();say('Last content edit undone.');};
$('prevPage').onclick = async () => { if (state.page > 0) { state.page--; await renderPage(); } };
$('nextPage').onclick = async () => { if (state.page < state.order.length - 1) { state.page++; await renderPage(); } };
$('zoomIn').onclick = async () => { state.scale = clamp(state.scale + 0.15, 0.5, 2.5); await renderPage(); };
$('zoomOut').onclick = async () => { state.scale = clamp(state.scale - 0.15, 0.5, 2.5); await renderPage(); };
$('rotatePage').onclick = async () => { const index = pageOriginalIndex(); state.rotations.set(index, ((state.rotations.get(index) || 0) + 90) % 360); await renderPage(); say('Page rotation queued.'); };
$('moveUp').onclick = async () => { if (state.page <= 0) return; [state.order[state.page - 1], state.order[state.page]] = [state.order[state.page], state.order[state.page - 1]]; state.page--; await renderPage(); say('Page order updated.'); };
$('moveDown').onclick = async () => { if (state.page >= state.order.length - 1) return; [state.order[state.page + 1], state.order[state.page]] = [state.order[state.page], state.order[state.page + 1]]; state.page++; await renderPage(); say('Page order updated.'); };
$('deletePage').onclick = async () => { if (state.order.length <= 1) return; if (!confirm('Delete this page from the exported PDF?')) return; state.order.splice(state.page, 1); state.page = Math.min(state.page, state.order.length - 1); await renderPage(); say('Page marked for deletion.'); };

$('downloadPdf').onclick = async () => {
  const button = $('downloadPdf'); button.disabled = true; say('Building your edited PDF…');
  try {
    const source = await PDFLib.PDFDocument.load(state.bytes);
    const sameOrder = state.order.length === source.getPageCount() && state.order.every((n,i)=>n===i);
    const output = sameOrder ? source : await PDFLib.PDFDocument.create();
    if (!sameOrder) {
      if (source.getForm().getFields().length) throw Error('Page reordering or deletion is not supported for interactive forms. Keep the original page order to preserve fields.');
      const copied = await output.copyPages(source, state.order);
      copied.forEach(page => output.addPage(page));
    }
    for (let pageIndex = 0; pageIndex < state.order.length; pageIndex++) {
      const original = state.order[pageIndex], page = output.getPages()[pageIndex];
      const rotation = state.rotations.get(original) || 0;
      if (rotation) page.setRotation(PDFLib.degrees((page.getRotation().angle + rotation) % 360));
      for (const edit of state.edits.get(original) || []) {
        if (edit.type === 'rect') {
          page.drawRectangle({ x: edit.x, y: edit.y, width: edit.w, height: edit.h, color: PDFLib.rgb(...hexRgb(edit.color)) });
        } else if (edit.type === 'cover') {
          page.drawRectangle({ x: edit.rect.x, y: edit.rect.y, width: edit.rect.w, height: edit.rect.h, color: PDFLib.rgb(...hexRgb(edit.cover)) });
        } else if (edit.type === 'replace') {
          page.drawRectangle({ x: edit.rect.x, y: edit.rect.y, width: edit.rect.w, height: edit.rect.h, color: PDFLib.rgb(...hexRgb(edit.cover)) });
          const image = await output.embedPng(edit.image);
          const fit = Math.min(1,edit.rect.w / edit.w, edit.rect.h / edit.h);
          const width = edit.w * fit, height = edit.h * fit;
          page.drawImage(image, { x: edit.x, y: edit.y + Math.max(0, edit.rect.h - height), width, height });
        } else if (edit.type === 'text') {
          const font = await output.embedFont(PDFLib.StandardFonts.Helvetica);
          edit.lines.forEach((line,i)=>{if(line)page.drawText(line,{x:edit.x,y:edit.y-i*edit.size*1.25,size:edit.size,font,color:PDFLib.rgb(...hexRgb(edit.color))});});
        } else if (edit.type === 'image') {
          const image = await output.embedPng(edit.image);
          page.drawImage(image, { x: edit.x, y: edit.y, width: edit.w, height: edit.h });
        }
      }
    }
    const bytes = await output.save();
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a'); link.href = url;
    link.download = (state.file.name.replace(/\.pdf$/i, '') || 'document') + '-edited.pdf';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    say('Edited PDF downloaded. Review the visible result, especially complex backgrounds and replaced text.');
  } catch (error) { say('Export failed: ' + error.message); }
  finally { button.disabled = false; }
};
function hexRgb(hex) { return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255); }

async function runOcr(all, forEditing = false) {
  if (!state.pdf) return;
  $('ocrPage').disabled = $('ocrAll').disabled = $('ocrSelect').disabled = true;
  if (!forEditing) $('ocrOutput').value = '';
  let worker;
  try {
    say('Loading OCR engine and language data. First use may take a little while…');
    const module = await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js');
    const language = $('ocrLang').value;
    worker = await module.createWorker(language, 1, { logger: message => {
      if (message.status) say('OCR: ' + message.status + (message.progress != null ? ' ' + Math.round(message.progress * 100) + '%' : ''));
    }});
    let output = '';
    const pages = all ? state.order : [pageOriginalIndex()];
    for (let count = 0; count < pages.length; count++) {
      const index = pages[count], page = await state.pdf.getPage(index + 1);
      const rotation = (page.rotate + (state.rotations.get(index) || 0)) % 360;
      const viewport = page.getViewport({ scale: 2, rotation });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const result = await worker.recognize(canvas);
      output += (all ? `--- Page ${index + 1} ---\n` : '') + (result.data.text || '').trim() + '\n\n';
      if (forEditing) {
        const words = (result.data.words || []).filter(word => word.text?.trim() && word.bbox && word.bbox.x1 > word.bbox.x0 && word.bbox.y1 > word.bbox.y0);
        const hits = words.map(word => {
          const box = { x: word.bbox.x0, y: word.bbox.y0, w: word.bbox.x1 - word.bbox.x0, h: word.bbox.y1 - word.bbox.y0 };
          return { text: word.text.trim(), rect: pdfRectFromViewportBox(viewport, box), confidence: word.confidence ?? 0 };
        });
        state.ocrHits.set(index, hits);
        if (hits.length) state.ocrModePages.add(index);
        else state.ocrModePages.delete(index);
        if (!hits.length) say('OCR read the page but did not return selectable word boxes. Try another OCR language or a clearer scan.');
      }
      $('ocrOutput').value = output;
      say(`OCR processed ${count + 1} of ${pages.length} page(s).`);
    }
    $('downloadOcr').disabled = !output.trim();
    if (forEditing) {
      await renderPage();
      const count = (state.ocrHits.get(pageOriginalIndex()) || []).length;
      say(count ? `OCR found ${count} selectable words. Click one highlighted word, edit it, then choose Replace text.` : 'OCR finished, but no selectable words were found.');
    } else say('OCR finished. Proofread the extracted text before using it.');
  } catch (error) {
    say('OCR could not start. Check your internet connection and try again. ' + error.message);
  } finally {
    if (worker) { try { await worker.terminate(); } catch {} }
    $('ocrPage').disabled = $('ocrAll').disabled = $('ocrSelect').disabled = false;
  }
}
$('ocrPage').onclick = () => runOcr(false, false);
$('ocrAll').onclick = () => runOcr(true, false);
$('ocrSelect').onclick = () => runOcr(false, true);
$('downloadOcr').onclick = () => {
  const blob = new Blob([$('ocrOutput').value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = 'waseem-pdf-ocr.txt'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

// Interactive form filling is distinct from visual content overlays.
import { describeFields, fillFields } from './pdf-form.mjs';
let formInputs = [];
async function loadFormFields() {
  const host=$('formFields'); host.replaceChildren(); formInputs=[]; $('downloadFilled').disabled=true;
  try {
    const fields=await describeFields(PDFLib,state.bytes);
    if (!fields.length) { host.textContent='No supported interactive text fields or checkboxes found.'; return; }
    for (const field of fields) {
      const label=document.createElement('label'); label.textContent=field.name;
      const control=document.createElement(field.multiline?'textarea':'input');
      if(field.kind==='checkbox'){control.type='checkbox';control.checked=field.value;}
      else {if(!field.multiline)control.type='text';control.value=field.value;}
      control.disabled=field.readOnly;label.append(control);host.append(label);
      if(!field.readOnly)formInputs.push({field,control});
    }
    $('downloadFilled').disabled=!formInputs.length;
  } catch(error){ host.textContent='Form fields unavailable: '+error.message; }
}
$('downloadFilled').onclick=async()=>{
  const button=$('downloadFilled'); button.disabled=true;
  try {
    const changes=formInputs.map(({field,control})=>({name:field.name,kind:field.kind,value:field.kind==='checkbox'?control.checked:control.value})).filter((item,i)=>item.value!==formInputs[i].field.value);
    const bytes=await fillFields(PDFLib,state.bytes,changes);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const a=document.createElement('a');a.href=url;a.download=state.file.name.replace(/\.pdf$/i,'')+'-filled.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    say('Filled form downloaded. Original printed content is unchanged.');
  }catch(error){say('Form export failed: '+error.message);}finally{button.disabled=false;}
};
