'use strict';
// Motor OCR de LUCARIO. La lectura (recorte → preprocesado → Tesseract spa+eng → extractores por tipo de equipo)
// está adaptada de plantillas-extension (MIT, ver THIRD_PARTY_NOTICES.md). A eso se añade la corrección de giro:
// si el texto en posición normal no da una serie o C MAC válida, se prueban giros de 90°, 180° y 270° y pequeñas
// inclinaciones. Solo se lee texto impreso: no se decodifican códigos de barras y no hay servicios externos.
const SERIAL_FORMATS=[
 /^(?:48575443|5A544547)[0-9A-F]{8}$/,
 /^414C434C[0-9A-F]{7,9}$/,
 /^53[0-9A-F]{13,14}$/,
 /^(?:HWTC|ZTEG|ALCL)[0-9A-F]{8}$/,
 /^(?:FHTT|MSTC|CMDC)[0-9A-Z]{6,14}$/,
 /^GZ\d{14}$/,
 /^ZTEATV\d{11}$/,
 /^ZTE[Y0](?=[A-Z0-9]{8,14}$)(?=[A-Z0-9]*\d)[A-Z0-9]+$/
];
const knownSerial=s=>SERIAL_FORMATS.some(re=>re.test(s));
const HFC_TEXT_MODEL_MATCHERS=[
 ['FAST3890V3 CM',/(?:F[@A]ST|FAST)\s*3890(?:\s*V3)?\b/i],
 ['FAST3686V2.2 CM',/(?:F[@A]ST|FAST)\s*3686\s*V2[.\s]*2\b/i],
 ['F@ST3686 CM',/(?:F[@A]ST|FAST)\s*3686\b/i],
 ['CGA4233CLP2 CM',/\bCGA\s*4233(?:CLP2)?\b/i],
 ['CGA2121 CM',/\bCGA\s*2121\b/i],
 ['TG3442A CM',/\bTG\s*3442A?\b/i],
 ['TG2482AL CM',/\bTG\s*2482(?:AL)?\b/i],
 ['Infinity601 CM',/\bINFINITY\s*601\b/i],
 ['TG862A',/\bTG\s*862A\b/i],['TG862G',/\bTG\s*862G?\b/i],
 ['DPC3928S',/\bDPC\s*3928S?\b/i],['DPQ3925',/\bDPQ\s*3925\b/i],
 ['TC7300',/\bTC\s*7300\b/i],['DPC3940L',/\bDPC\s*3940L?\b/i]
];
const DEVICE_TEXT_MODEL_MATCHERS=[
 ['HG8145X6-10','ONT',/(?:[HE]G)?8145\s*X6\s*[-–]?\s*10\b|\bX6\s*[-–]?\s*10\b/i],
 ['HG8145X6-13','ONT',/(?:[HE]G)?8145\s*X6\s*[-–]?\s*13\b|\bX6\s*[-–]?\s*13\b/i],
 ['HG8245W5-6T','ONT',/(?:[HE]G)?8245\s*W5(?:\s*[-–]?\s*6T)?\b/i],
 ['HG8145V5','ONT',/(?:[HE]G)?8145\s*V5\b/i],
 ['F6600PV9.0.12','ONT',/\bF6600\s*P?(?:V9[.\s]*0[.\s]*12)?\b|\b6600P\b/i],
 ['F680V6.0.08','ONT',/\bF680(?:V6[.\s]*0[.\s]*08)?\b/i],
 ['F@ST5670v2','ONT',/(?:F[@A]ST|FAST)\s*5670(?:\s*V2)?\b/i],
 ['B866V2-H','DECO IPTV',/\bB866V2\s*[-_]?\s*H\b/i],
 ['B866V2','DECO IPTV',/\bB866V2\b/i],
 ['SEI800AMXPE','DECO IPTV',/\bSEI\s*800(?:\s*AMX(?:PE)?)?\b/i],
 ['DCX525','DECO HFC',/\bDCX\s*525\b/i],
 ['DTA 101','DECO HFC',/\bDTA\s*101\b/i],
 ['DCX700','DECO HFC',/\bDCX\s*700\b/i],
 ['REPETIDOR ZXHN H3601P 180000528400 ZTE','REPETIDOR',/\b(?:ZXHN\s*)?H3601P\b|\b180000528400\b/i],
 ['ROUTER K562E-10 50087708 HUAWEI','REPETIDOR',/\bK562E(?:\s*[-–]?\s*10)?\b|\b50087708\b/i]
];

const runtime=globalThis.chrome?.runtime;
const here=file=>new URL(file,location.href).href;
const MAX_SIDE=2000,TIME_BUDGET_MS=6000;
let workerPromise=null,hfcOuiPromise=null,busy=false,workerParams='';

async function loadHfcOui(){
 if(!hfcOuiPromise)hfcOuiPromise=(async()=>{
  try{
   const url=runtime?.getURL?runtime.getURL('data/catalogo_equipos_referencia.json'):new URL('../data/catalogo_equipos_referencia.json',location.href).href;
   const response=await fetch(url,{cache:'force-cache'});if(!response.ok)return {};
   const catalog=await response.json();return catalog.ouiHfc&&typeof catalog.ouiHfc==='object'?catalog.ouiHfc:{};
  }catch{return {};}
 })();
 return hfcOuiPromise;
}
function getWorker(){
 if(!workerPromise)workerPromise=Tesseract.createWorker('spa+eng',Tesseract.OEM.LSTM_ONLY,{
  workerPath:here('worker.min.js'),corePath:here('tesseract-core-simd.wasm.js'),langPath:here('./'),workerBlobURL:false,cacheMethod:'write'
 }).catch(error=>{workerPromise=null;throw error;});
 return workerPromise;
}
async function recognize(canvas,psm){
 const worker=await getWorker();
 if(workerParams!==String(psm)){await worker.setParameters({tessedit_pageseg_mode:String(psm)});workerParams=String(psm);}
 return (await worker.recognize(canvas)).data.text||'';
}

// ---- Preprocesado (plantillas-extension): escala, gris y contraste. ----
function preprocessCanvas(source){
 let scale=1;
 if(source.width<1200&&source.height<1200)scale=Math.min(2,1400/Math.max(source.width,source.height));
 else if(Math.max(source.width,source.height)>MAX_SIDE)scale=MAX_SIDE/Math.max(source.width,source.height);
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 const img=ctx.getImageData(0,0,canvas.width,canvas.height),d=img.data;
 for(let i=0;i<d.length;i+=4){
  const gray=.299*d[i]+.587*d[i+1]+.114*d[i+2];
  const v=Math.max(0,Math.min(255,(gray-128)*1.3+128));
  d[i]=d[i+1]=d[i+2]=v;
 }
 ctx.putImageData(img,0,0);
 return canvas;
}
// Borra como imagen las franjas de barras (filas con mucha variación horizontal y casi ninguna vertical) para que no
// confundan la segmentación de líneas de Tesseract. No se decodifican: solo se rellenan de blanco.
function eraseBarRows(canvas){
 const W=canvas.width,H=canvas.height,ctx=canvas.getContext('2d',{willReadFrequently:true});
 const img=ctx.getImageData(0,0,W,H),d=img.data,K=3;
 const flag=new Uint8Array(H);
 for(let y=1;y<H-K;y++){
  let h=0,v=0;
  for(let x=1;x<W;x++){const a=y*W+x;h+=Math.abs(d[a*4]-d[(a-1)*4]);v+=Math.abs(d[a*4]-d[(a+K*W)*4]);}
  h/=W-1;v/=W-1;
  if(h>=10&&v<.3*h)flag[y]=1;
 }
 const minRun=Math.max(6,Math.round(H*.05));let y=0,erased=false;
 while(y<H){
  if(!flag[y]){y++;continue;}
  let e=y;while(e<H&&(flag[e]||(e+1<H&&flag[e+1])||(e+2<H&&flag[e+2])))e++;
  if(e-y>=minRun){
   for(let r=Math.max(0,y-2);r<Math.min(H,e+2);r++)for(let x=0;x<W;x++){const a=(r*W+x)*4;d[a]=d[a+1]=d[a+2]=255;}
   erased=true;
  }
  y=e+1;
 }
 if(erased)ctx.putImageData(img,0,0);
 return canvas;
}
// Variante para fotos con poco contraste o muy pequeñas: amplía por interpolación y estira el histograma
// entre los percentiles 2 y 98 (en vez de fijar el punto medio en 128).
function stretchCanvas(source){
 const scale=Math.max(1,Math.min(3,1600/Math.max(source.width,source.height)));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 const img=ctx.getImageData(0,0,canvas.width,canvas.height),d=img.data,hist=new Uint32Array(256);
 for(let i=0;i<d.length;i+=4){const g=Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2]);d[i]=g;hist[g]++;}
 const total=canvas.width*canvas.height;let acc=0,lo=0,hi=255;
 for(let v=0;v<256;v++){acc+=hist[v];if(acc>=total*.02){lo=v;break;}}
 acc=0;for(let v=255;v>=0;v--){acc+=hist[v];if(acc>=total*.02){hi=v;break;}}
 const range=Math.max(40,hi-lo);
 for(let i=0;i<d.length;i+=4){const v=Math.max(0,Math.min(255,(d[i]-lo)*255/range));d[i]=d[i+1]=d[i+2]=v;}
 ctx.putImageData(img,0,0);
 return canvas;
}
// Gira cualquier ángulo (grados, horario) sobre un lienzo que contiene todo el rectángulo girado: el texto no se recorta.
function rotated(image,angle){
 const rad=angle*Math.PI/180,cos=Math.abs(Math.cos(rad)),sin=Math.abs(Math.sin(rad));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(image.width*cos+image.height*sin));
 canvas.height=Math.max(1,Math.round(image.width*sin+image.height*cos));
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rad);
 ctx.drawImage(image,-image.width/2,-image.height/2);
 return canvas;
}

// ---- Extractores (plantillas-extension) ----
function normalizeHexMac(raw,loose){
 // Con la etiqueta CM MAC delante se corrigen confusiones típicas de OCR (S→5, I/L→1, G→6, O/Q→0).
 const base=String(raw||'').toUpperCase().replace(/[\s:.\-]/g,'');
 const clean=(loose?base.replace(/[OQ]/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/G/g,'6'):base.replace(/O/g,'0')).replace(/[^0-9A-F]/g,'');
 return clean.length===12&&clean===(loose?base.replace(/[OQ]/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/G/g,'6'):base.replace(/O/g,'0'))?clean:'';
}
const LOOSE_TOKEN='([0-9A-FOQILSG]{2}(?:[:.\\- \\t]?[0-9A-FOQILSG]{2}){5})';
const MAC_TOKEN='([0-9A-FO]{2}(?:[:.\\- \\t]?[0-9A-FO]{2}){5}|[0-9A-FO]{4}\\.[0-9A-FO]{4}\\.[0-9A-FO]{4}|[0-9A-FO]{12})';
const CM_LABEL='(?:C[ ._/-]*M?[ ._/-]*MAC|HFC[\\s._-]*MAC|CABLE\\s*MODEM\\s*MAC|DOCSIS\\s*MAC|RF[\\s._-]*MAC)(?:\\s+ADDR(?:ESS)?)?(?:\\s*\\([^)\\n]{1,30}\\))?';
const AUX_MAC=/\b(?:E?MTA|VOICE|TEL(?:EFONIA)?|VOIP|WAN|CPE|GATEWAY|GW|ROUTER|ETH(?:ERNET)?|USB|LAN|WIFI|WLAN|HOST)[\s._-]*MAC\b/;
function extractEmtaCmMac(rawText,allowBare,ouiHfc){
 const text=String(rawText||'').normalize('NFKC').toUpperCase();
 if(!text)return '';
 const lines=text.split(/[\r\n]+/);
 // 1) Etiqueta CM MAC / CMAC con su valor (misma línea o la siguiente). Es la fuente prioritaria.
 const labelRe=new RegExp('(?<![A-Z])'+CM_LABEL+'\\s*[:;#=\\-]?\\s*'+LOOSE_TOKEN);
 for(let i=0;i<lines.length;i++){
  const line=lines[i],m=labelRe.exec(line);
  if(m&&!AUX_MAC.test(line.slice(0,m.index+2))){const mac=normalizeHexMac(m[1],true);if(mac)return mac;}
  if(new RegExp('(?<![A-Z])'+CM_LABEL+'\\s*[:;#=\\-]?\\s*$').test(line)&&lines[i+1]){
   const next=new RegExp(LOOSE_TOKEN).exec(lines[i+1]);const mac=next&&normalizeHexMac(next[1],true);if(mac)return mac;
  }
 }
 const clean=lines.filter(line=>!AUX_MAC.test(line)).join('\n');
 // 2) «MAC:» genérico fuera de las líneas auxiliares.
 const generic=new RegExp('(?:^|[\\s\\n])MAC(?:\\s*ADD(?:RESS)?)?(?:\\s*\\([^)\\n]{1,30}\\))?\\s*[:;#=\\-]?\\s*'+MAC_TOKEN).exec(clean);
 if(generic){const mac=normalizeHexMac(generic[1]);if(mac)return mac;}
 // 3) Una MAC con OUI de equipo HFC conocido.
 const tokens=clean.match(/\b(?:[0-9A-FO]{2}[:-]){5}[0-9A-FO]{2}\b|\b[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}\b|\b[0-9A-FO]{12}\b/g)||[];
 // El modo de texto disperso puede partir una MAC en fragmentos («184859 663CB3»): se une solo si el OUI es conocido.
 const joined=clean.replace(/\s+/g,' ').match(/(?<![0-9A-Z])[0-9A-FO]{2,10}(?: [0-9A-FO]{2,10}){1,5}(?![0-9A-Z])/g)||[];
 const known=[...new Set(tokens.concat(joined).map(t=>normalizeHexMac(t)).filter(mac=>mac&&ouiHfc[mac.slice(0,6)]))];
 if(known.length===1)return known[0];
 // 4) Sin etiqueta ni OUI conocido solo se acepta si el tipo elegido es EMTA y hay una única cadena hexadecimal.
 if(allowBare){
  const bare=[...new Set((clean.match(/\b[0-9A-FO]{12}\b/g)||[]).map(normalizeHexMac).filter(Boolean))];
  if(bare.length===1)return bare[0];
 }
 return '';
}
// ¿La C MAC leída aparece justo después de la etiqueta CM MAC / CMAC?
function hasCmLabel(text,mac){
 if(!mac)return false;
 const re=new RegExp('(?<![A-Z])'+CM_LABEL+'\\s*[:;#=\\-]?\\s*'+LOOSE_TOKEN);
 return String(text||'').normalize('NFKC').toUpperCase().split(/\r?\n/).some(l=>{const m=re.exec(l);return m&&normalizeHexMac(m[1],true)===mac;});
}
function extractOntData(rawText,allowBare){
 const text=String(rawText||'').toUpperCase(),out={serial:''};
 const hex=text.match(/\b((?:48575443|5A544547)[0-9A-FO]{8})\b/);
 if(hex)out.serial=hex[1].replace(/O/g,'0');
 else{
  const vendor=text.match(/\b((?:HWTC|ZTEG|FHTT|ALCL|MSTC|CMDC)[0-9A-Z]{6,14})\b/);
  if(vendor)out.serial=vendor[1];
  else{
   const labeled=text.match(/(?:GPON[\s._-]*S\/?N|PON[\s._-]*S\/?N|ONT[\s._-]*S\/?N|S\/?N|SN|SERIAL)[:\s;#=-]*([0-9A-Z]{8,20})\b/);
   if(labeled)out.serial=labeled[1];
   else if(allowBare){
    const lines=text.split(/[\r\n]+/).map(l=>l.replace(/\s+/g,'')).filter(l=>/^[0-9A-Z]{12,20}$/.test(l)&&/\d/.test(l)&&/[G-Z]/.test(l));
    if(lines.length===1)out.serial=lines[0];
   }
  }
 }
 return out;
}
function extractDecoData(rawText,hfc,allowBare){
 const text=String(rawText||'').toUpperCase(),out={serial:'',ua:''};
 if(hfc){
  const ua=String(rawText||'').match(/(?:^|\b)(?:U\.?[ \t]*\/?[ \t]*A\.?|UNIT[ \t]+ADD(?:RESS)?)[:;#=\-\s]*([0-9A-Za-z]{2,6}(?:[ \t-][0-9A-Za-z]{2,6}){1,5}|[0-9A-Za-z]{10,24})(?=$|[ \t,;\r\n])/im);
  if(ua)out.ua=ua[1].trim().replace(/\s*-\s*/g,'-').replace(/\s+/g,'-').toUpperCase();
  const host=text.match(/(?:H[O0]ST[\s._-]*(?:S\/?[NM]|5\/?N|SERIAL(?:\s*NO\.?)?)|H\/?S\/?N|HSN)[:\s;#=-]*([0-9A-Z][0-9A-Z-]{5,22})/);
  if(host)out.serial=host[1].replace(/[\s-]+/g,'');
  return out;
 }
 const zte=text.match(/\b(ZTE[0-9A-Z]{6,22})\b/)||text.match(/\b2TE([0-9A-Z]{6,22})\b/);
 if(zte)out.serial=zte[0].startsWith('ZTE')?zte[1]:'ZTE'+zte[1];
 else{
  const gz=text.match(/(?:STB[\s._-]*(?:S\/?N|SN|5N|SERIAL)|S\/?N|SN)[:\s;#=-]*(GZ[0-9A-Z]{6,22})\b/)||text.match(/\b(GZ[0-9A-Z]{6,22})\b/);
  if(gz)out.serial=gz[1];
  else{
   const stb=text.match(/STB[\s._-]*(?:S\/?N|SN|5N|SERIAL)[:\s;#=-]*([0-9A-Z]{8,22})\b/);
   if(stb)out.serial=stb[1];
  }
 }
 return out;
}
function extractRepeaterData(rawText){
 const text=String(rawText||'').toUpperCase();
 const dsn=text.match(/\bD[\s._\/-]*(?:S\/?N|SN|5N)\b[:\s;#=-]*([0-9A-Z]{8,24})\b/);
 if(dsn)return {serial:dsn[1]};
 const zte=text.match(/\b(ZTE[0-9A-Z]{6,22})\b/);
 if(zte)return {serial:zte[1]};
 const hw=text.match(/\b((?:48575443|HWTC)[0-9A-Z]{8,14})\b/);
 if(hw)return {serial:hw[1].replace(/O/g,'0')};
 const sn=text.match(/(?:^|[\s\n])(?!D[\s._\/-]*SN)(?:S\/?N|SN)[:\s;#=-]*([0-9A-Z]{8,22})\b/);
 return {serial:sn?sn[1]:''};
}

// ---- Reglas de LUCARIO ----
const one=set=>set.size===1?[...set][0]:'';
const HEX_CONFUSION={O:'0',Q:'0',D:'0',I:'1',L:'1',S:'5',Z:'2',G:'6',B:'8'};
function normalizeSerial(token){
 let t=/^ZTEO(?=[A-Z0-9]{8,})/.test(token)?'ZTE0'+token.slice(4):token;
 // Series hexadecimales de 16 caracteres: se corrige un carácter no hexadecimal solo si el resultado es único.
 const m=/^(48575443|5A544547)([A-Z0-9]{8})$/.exec(t);
 if(m&&!/^[0-9A-F]{8}$/.test(m[2])){
  const fixed=[...m[2]].map(c=>/[0-9A-F]/.test(c)?c:HEX_CONFUSION[c]||c).join('');
  if(/^[0-9A-F]{8}$/.test(fixed))t=m[1]+fixed;
 }
 return t;
}
function knownSerialIn(text){
 const found=new Set();
 for(const line of String(text||'').normalize('NFKC').toUpperCase().split(/\r?\n/)){
  for(const variant of new Set([line,line.replace(/\s+/g,'')]))
   for(const token of variant.match(/[A-Z0-9]{12,24}/g)||[]){const s=normalizeSerial(token);if(knownSerial(s))found.add(s);}
 }
 return one(found);
}
function detectDeviceModel(text){
 const hfc=HFC_TEXT_MODEL_MATCHERS.find(([,re])=>re.test(String(text||'')));
 if(hfc)return {model:hfc[0],equipmentType:'EMTA'};
 const match=DEVICE_TEXT_MODEL_MATCHERS.find(([, ,re])=>re.test(String(text||'')));
 return match?{model:match[0],equipmentType:match[1]}:{};
}
// Convierte el texto leído en el resultado que espera la interfaz. El tipo elegido decide las cadenas ambiguas
// (solo números/hex): sin ese contexto no se clasifican como serie ni como C MAC.
function interpret(text,kind,type,ouiHfc){
 const t=String(type||'').toUpperCase(),emta=t==='EMTA';
 if(kind==='UA')return null;
 const wantMac=kind==='MAC'||emta;
 if(wantMac||kind==='equipo'){
  const mac=extractEmtaCmMac(text,wantMac&&(emta||kind==='MAC'),ouiHfc);
  const labeled=hasCmLabel(text,mac);
  if(mac&&(wantMac||ouiHfc[mac.slice(0,6)])){
   const model=ouiHfc[mac.slice(0,6)];
   return {ok:true,kind:'MAC',value:mac,...(model?{model,equipmentType:'EMTA'}:detectDeviceModel(text)),...(labeled&&model?{confirmed:true}:{})};
  }
  if(wantMac)return null;
 }
 let serial=knownSerialIn(text),ua='';
 if(!serial){
  if(t==='REPETIDOR')serial=normalizeSerial(extractRepeaterData(text).serial);
  else if(t.startsWith('DECO')){const d=extractDecoData(text,t==='DECO HFC',false);serial=normalizeSerial(d.serial);ua=d.ua;}
  else if(t==='ONT')serial=normalizeSerial(extractOntData(text,true).serial);
  else{
   serial=normalizeSerial(extractOntData(text,false).serial)||normalizeSerial(extractDecoData(text,false,false).serial)||normalizeSerial(extractRepeaterData(text).serial);
  }
 }
 if(!/^[A-Z0-9]{8,24}$/.test(serial||''))return null;
 if(/^[0-9A-F]{12}$/.test(serial)&&!knownSerial(serial))return null;
 // ZTE… solo vale con un formato conocido (repetidor ZTEY/ZTE0, deco ZTEATV, ONT ZTEG+hex): una cadena ZTE libre es una lectura dudosa.
 if(serial.startsWith('ZTE')&&!knownSerial(serial))return null;
 if(!knownSerial(serial)&&((serial.match(/\d/g)||[]).length<5||serial.length<10))return null;
 const device=detectDeviceModel(text);
 return {ok:true,kind:'Serie',value:serial,...(/^\d{7,18}$/.test(ua.replace(/-/g,''))?{ua:ua.replace(/-/g,'')}:{}),...(device.model?device:{})};
}

// ---- Flujo: una pasada en la orientación original y, solo si no hay valor válido, giros e inclinaciones. ----
async function scanMessage({kind,mime,base64,equipmentType=''}){
 if(busy)return {ok:false};
 busy=true;let bitmap=null;
 try{
  if(!['Serie','MAC','UA','equipo'].includes(kind))return {ok:false};
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  bitmap=await createImageBitmap(new Blob([bytes],{type:mime}));
  const [ouiHfc]=await Promise.all([loadHfcOui(),getWorker()]);
  const tall=bitmap.height>bitmap.width*1.4;
  // Giros de 90° primero en recortes altos; después inclinaciones suaves y una pasada de texto disperso.
  // [ángulo, modo]: 'auto' = bloque o línea según la forma; 'sparse' = texto disperso (encuentra la línea entre barras).
  // [ángulo, modo, preprocesado]. 'auto' = bloque o línea según la forma; 'sparse' = texto disperso (encuentra la
  // línea entre franjas de barras); 'zip' = preprocesado de plantillas-extension; 'stretch' = ampliación y contraste.
  const stages=(tall?[[90,'auto','zip'],[270,'auto','zip'],[0,'auto','zip'],[0,'auto','nobars'],[0,'auto','nobars-stretch'],[0,'sparse','zip'],[90,'auto','stretch'],[270,'auto','stretch'],[180,'auto','zip'],[90,'sparse','zip'],[270,'sparse','zip']]
   :[[0,'auto','zip'],[0,'auto','nobars'],[0,'auto','nobars-stretch'],[0,'sparse','zip'],[0,'auto','stretch'],[90,'auto','zip'],[270,'auto','zip'],[180,'auto','zip'],[0,'sparse','stretch'],[90,'sparse','zip'],[270,'sparse','zip']])
   .concat([[-12,'sparse','zip'],[12,'sparse','zip'],[-12,'auto','stretch'],[12,'auto','stretch'],[-25,'sparse','zip'],[25,'sparse','zip']]);
  const big=Math.max(bitmap.width,bitmap.height)>=900&&Math.min(bitmap.width,bitmap.height)>=500;
  if(big)stages.splice(1,0,[0,'tiles','zip'],[90,'tiles','zip'],[270,'tiles','zip']);
  const started=performance.now(),votes=new Map();let first=null;
  for(let i=0;i<stages.length;i++){
   if(i>0&&performance.now()-started>TIME_BUDGET_MS)break;
   const [angle,mode,prep]=stages[i];
   const base=angle?rotated(bitmap,angle):bitmap;
   let text;
   const psm=mode==='sparse'?11:6;
   if(mode==='tiles'){
    // Fotos completas: se lee por franjas a resolución original (la etiqueta ocupa una parte pequeña).
    const n=Math.max(2,Math.min(5,Math.round(base.height/350))),h=Math.ceil(base.height/n*1.3),parts=[];
    for(let t=0;t<n;t++){
     if(t>0&&performance.now()-started>TIME_BUDGET_MS)break;
     const y=Math.min(base.height-h,Math.round(t*(base.height-h)/Math.max(1,n-1)));
     const band=document.createElement('canvas');band.width=base.width;band.height=Math.min(h,base.height);
     band.getContext('2d').drawImage(base,0,Math.max(0,y),base.width,band.height,0,0,band.width,band.height);
     parts.push(await recognize(preprocessCanvas(band),6));
    }
    text=parts.join('\n');
   }else{
    const canvas=prep==='stretch'?stretchCanvas(base):prep==='nobars'?eraseBarRows(preprocessCanvas(base)):prep==='nobars-stretch'?eraseBarRows(stretchCanvas(base)):preprocessCanvas(base);
    text=await recognize(canvas,canvas.width/canvas.height>=5&&mode!=='sparse'?7:psm);
   }
   const result=interpret(text,kind,equipmentType,ouiHfc);
   if(!result)continue;
   // Una C MAC con etiqueta y OUI conocido se acepta de inmediato. Cualquier otra lectura se confirma con una
   // segunda pasada de preprocesado distinto (evita confundir C/0, B/8…); si no coincide, se sigue probando.
   if(result.confirmed){delete result.confirmed;return result;}
   const key=result.kind+result.value;
   votes.set(key,(votes.get(key)||0)+1);first=first||result;
   if(votes.get(key)>=2)return result;
   const alt=prep==='stretch'?'zip':prep==='zip'?'stretch':prep==='nobars'?'nobars-stretch':'nobars';
   if(mode==='tiles')return result;
   const base2=base,canvas2=alt==='stretch'?stretchCanvas(base2):alt==='nobars'?eraseBarRows(preprocessCanvas(base2)):alt==='nobars-stretch'?eraseBarRows(stretchCanvas(base2)):preprocessCanvas(base2);
   const again=interpret(await recognize(canvas2,canvas2.width/canvas2.height>=5&&mode!=='sparse'?7:psm),kind,equipmentType,ouiHfc);
   if(again){
    const key2=again.kind+again.value;votes.set(key2,(votes.get(key2)||0)+1);
    if(votes.get(key2)>=2){delete again.confirmed;return again;}
   }
  }
 // Sin coincidencia entre pasadas se devuelve la primera lectura válida; la interfaz pide revisarla.
  if(first){delete first.confirmed;return first;}
  return {ok:false};
 }catch{return {ok:false};}
 finally{bitmap?.close?.();busy=false;}
}
if(runtime?.id){
 runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==runtime.id||sender.tab)return false;
  if(message?.action==='lucarioWarmOcrEngine'){getWorker().then(()=>respond({ok:true})).catch(()=>respond({ok:false}));return true;}
  if(message?.action!=='lucarioLocalOcrEngine')return false;
  scanMessage(message).then(respond);return true;
 });
}else if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
 addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==window.parent||window.parent===window||
     event.data?.action!=='lucarioLocalOcrEngine'||event.ports.length!==1)return;
  const port=event.ports[0];
  scanMessage(event.data).then(result=>{port.postMessage(result);port.close();});
 });
}
