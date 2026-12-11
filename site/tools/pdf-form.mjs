export async function describeFields(lib,bytes){
  const doc=await lib.PDFDocument.load(bytes);
  return doc.getForm().getFields().flatMap(f=>{
    const base={name:f.getName(),readOnly:f.isReadOnly()};
    if(f instanceof lib.PDFTextField)return [{...base,kind:'text',multiline:f.isMultiline(),value:f.getText()||''}];
    if(f instanceof lib.PDFCheckBox)return [{...base,kind:'checkbox',value:f.isChecked()}];
    return [];
  });
}
export async function fillFields(lib,bytes,changes){
  const doc=await lib.PDFDocument.load(bytes);const form=doc.getForm();
  const font=await doc.embedFont(lib.StandardFonts.Helvetica);
  for(const {name,kind,value} of changes){
    const field=form.getField(name);if(field.isReadOnly())throw Error('Field is read-only: '+name);
    if(kind==='text' && field instanceof lib.PDFTextField){
      font.encodeText(value.replace(/\r?\n/g,''));
      field.setText(value);field.updateAppearances(font);
    }else if(kind==='checkbox' && field instanceof lib.PDFCheckBox){value?field.check():field.uncheck();field.defaultUpdateAppearances();}
    else throw Error('Unsupported form field: '+name);
  }
  return doc.save({updateFieldAppearances:false});
}
