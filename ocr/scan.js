'use strict';
// Lee solo identificadores del equipo. OCR.Space se usa como respaldo cuando el OCR local falla.
const SERIAL_FORMATS=[
 /^(?:48575443|5A544547|414C434C)[0-9A-F]{7,9}$/,
 /^53[0-9A-F]{13,14}$/,
 /^(?:HWTC|ZTEG|ALCL)[0-9A-F]{8}$/,
 /^(?:FHTT|MSTC|CMDC)[0-9A-Z]{6,14}$/,
 /^GZ\d{14}$/,
 /^ZTEATV\d{11}$/,
 /^ZTEY(?=[A-Z0-9]{8,14}$)(?=[A-Z0-9]*\d)[A-Z0-9]+$/
];
const knownSerial=s=>SERIAL_FORMATS.some(re=>re.test(s));
function macCode(input){
 const text=String(input||'').toUpperCase();
 const candidates=text.match(/(?<![A-Z0-9])[A-Z0-9](?:[\s:._-]*[A-Z0-9]){11}(?![A-Z0-9])/g)||[];
 for(const token of candidates){
  const value=token.replace(/[\s:._-]/g,'').replace(/[OQ]/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/G/g,'6');
  if(/^[0-9A-F]{12}$/.test(value))return value;
 }
 return '';
}
const one=set=>set.size===1?[...set][0]:'';
function scanCandidates(ouiHfc={}){
 return {bars:new Set(),regions:[],serial:new Map(),cable:new Map(),mac:new Map(),ua:new Map(),models:new Map(),ouiHfc,emtaDetected:false};
}
function addRead(map,v,weight,pass){
 if(!v)return;
 const x=map.get(v)||{weight,passes:new Set()};
 x.weight=Math.max(x.weight,weight);x.passes.add(pass);map.set(v,x);
}
const serialBase='(?:[A-Z0-9][A-Z0-9-]{6,22})';
const labels={
 specific:/^\s*(?:(?:[DSG]\s*)?[-./]\s*S\s*[/.-]?\s*N|(?:GPON|STB|ONT)\s*(?:S\s*[/.-]?\s*N|SERIAL(?:\s+(?:NUMBER|NO\.?))?)|N[UÚ]MERO\s+DE\s+SER[IL]E|SERIE(?:\s+ONT)?)\b/,
 normal:/^\s*(?:S\s*[/.-]?\s*N|SERIAL(?:\s+(?:NUMBER|NO\.?))?)\b/,
 cable:/\b(?:C\s*M?\s*MAC|C[ ._/-]+MAC|CABLE\s+MODEM\s+MAC|DOCSIS\s+MAC|HFC\s+MAC)(?:\s+(?:ADDRESS|ADDR))?(?:\s*\(\s*NODE\s*ID\s*\))?\s*[:#= -]*/,
 skip:/\b(?:PACKING|PROD(?:UCT)?\s*[I1]D|EAN|FCC|PASSWORD|WIFI\s+KEY|WLAN\s+KEY|SSID)\b/
};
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
function detectDeviceModel(text){
 const hfc=HFC_TEXT_MODEL_MATCHERS.find(([,re])=>re.test(String(text||'')));
 if(hfc)return {model:hfc[0],equipmentType:'EMTA'};
 const match=DEVICE_TEXT_MODEL_MATCHERS.find(([, ,re])=>re.test(String(text||'')));
 return match?{model:match[0],equipmentType:match[1]}:{};
}
function offsetMac(mac,offset){
 const hex=String(mac||'').replace(/[^0-9A-F]/gi,'');
 if(hex.length!==12)return '';
 const value=(BigInt('0x'+hex)+BigInt(offset))&0xffffffffffffn;
 return value.toString(16).toUpperCase().padStart(12,'0').match(/.{2}/g).join(':');
}
function extractEmtaCmMac(rawText,allowBareFallback=false,ouiHfc={}){
 if(!rawText)return '';
 const text=String(rawText).toUpperCase(), lines=text.split(/[\r\n]+/);
 const macToken=/[0-9A-FO]{2}(?:[:.\- \t]?[0-9A-FO]{2}){5}|[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}|[0-9A-FO]{12}/i;
 const cmLabel=/(?:CM[\s._-]*MAC|CMAC|HFC[\s._-]*MAC|CABLE\s*MODEM\s*MAC|RF[\s._-]*MAC)(?:\s*\([^\n)]{1,30}\))?\s*[:;#=\-]?\s*/i;
 const explicit=text.match(new RegExp(cmLabel.source+'('+macToken.source+')','i'));
 if(explicit){const mac=macCode(explicit[1]);if(mac)return mac;}
 for(let i=0;i<lines.length;i++){
  if(!/(?:CM[\s._-]*MAC|CMAC|HFC[\s._-]*MAC|CABLE\s*MODEM\s*MAC|RF[\s._-]*MAC)/i.test(lines[i]))continue;
  const here=lines[i].match(macToken),next=lines[i+1]&&!/\b(?:E?MTA|WAN|MTA)\s*MAC\b/i.test(lines[i+1])?lines[i+1].match(macToken):null;
  const mac=macCode(here?.[0]||next?.[0]||'');if(mac)return mac;
 }
 const nonAux=lines.filter(line=>!/(?:E?MTA|VOICE|TEL(?:EFONIA)?|VOIP|WAN|CPE|GATEWAY|GW|ROUTER|ETH(?:ERNET)?|USB|LAN|WIFI|WLAN|HOST)[\s._-]*MAC\b/i.test(line)).join('\n');
 const generic=nonAux.match(new RegExp('(?:^|[\\s\\n])MAC(?:\\s*ADD(?:RESS)?)?(?:\\s*\\([^\\n)]{1,30}\\))?\\s*[:;#=\\-]?\\s*('+macToken.source+')','i'));
 if(generic){const mac=macCode(generic[1]);if(mac)return mac;}
 const candidates=nonAux.match(/\b(?:[0-9A-FO]{2}[:-]){5}[0-9A-FO]{2}\b|\b[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}\b|\b[0-9A-FO]{12}\b/g)||[];
 const known=candidates.map(macCode).filter(mac=>mac&&ouiHfc[mac.slice(0,6)]).sort((a,b)=>a.localeCompare(b));
 if(known.length)return known[0];
 const separated=candidates.map(macCode).find(Boolean);if(separated)return separated;
 if(allowBareFallback){const bare=nonAux.match(/\b[0-9A-FO]{12}\b/g)||[];for(const token of bare){const mac=macCode(token);if(mac)return mac;}}
 return '';
}
function extractEmtaSuite(rawText,ouiHfc={}){
 const cmMac=extractEmtaCmMac(rawText,false,ouiHfc);
 if(!cmMac)return {cmMac:'',mtaMac:'',wanMac:'',model:''};
 const model=ouiHfc[cmMac.slice(0,6)]||HFC_TEXT_MODEL_MATCHERS.find(([,re])=>re.test(String(rawText||'')))?.[0]||'';
 const mtaOffset=/SAGEMCOM|F[@A]ST\s*3686|F[@A]ST\s*3890/i.test(model)?3:1;
 const wanOffset=/INFINITY\s*601/i.test(model)?3:2;
 return {cmMac,mtaMac:offsetMac(cmMac,mtaOffset),wanMac:offsetMac(cmMac,wanOffset),model};
}
function looksLikeEmta(raw,ouiHfc={}){
 const text=String(raw||'').toUpperCase();
 if(/(?:CM[\s._-]*MAC|CMAC|HFC[\s._-]*MAC|E?MTA[\s._-]*MAC|CABLE\s*MODEM|DOCSIS|\bHFC\b)/i.test(text)||HFC_TEXT_MODEL_MATCHERS.some(([,re])=>re.test(text)))return true;
 const tokens=text.match(/\b[0-9A-FO]{12}\b/g)||[];
 return tokens.some(token=>{const mac=macCode(token);return mac&&ouiHfc[mac.slice(0,6)];});
}
function addOcrText(pool,raw,pass,emtaHint=false) {
 const isEmta=emtaHint||looksLikeEmta(raw,pool.ouiHfc);
 if(isEmta)pool.emtaDetected=true;
 const suite=isEmta?extractEmtaSuite(raw,pool.ouiHfc):{cmMac:'',mtaMac:'',wanMac:'',model:''};
 const device=detectDeviceModel(raw);
 if(suite.cmMac){addRead(pool.cable,suite.cmMac,3,pass);pool.models.set(suite.cmMac,{...suite,equipmentType:'EMTA'});}
 const lines=String(raw||'').normalize('NFKC').toUpperCase().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 for(const [i,line] of lines.entries()){
  const m=line.match(labels.cable);
  if(m){
   let cm=macCode(line.slice(m.index+m[0].length));
   // OCR a menudo separa "CM MAC (Node ID)" y el valor en renglones distintos.
   if(!cm){const next=lines[i+1]||'';if(!/\b(?:MTA|WAN)\s*MAC\b/.test(next))cm=macCode(next);}
   addRead(pool.cable,cm,3,pass);
  }
  const plain=line.match(/^MAC(?:\s+ADDRESS)?\s*[:#= -]+(.*)$/);
  if(plain)addRead(pool.mac,macCode(plain[1]),1,pass);
  const ua=line.match(/^U\s*\.?\s*A\.?\s*[:#= -]+(\d{7,18})(?!\w)/);
  if(ua)addRead(pool.ua,ua[1],2,pass);
  if(labels.skip.test(line))continue;
  const label=line.match(labels.specific)||line.match(labels.normal);
  const text=label ? line.slice(label[0].length).replace(/^\s*[:#= -]+\s*/,'') : line;
  const value=text.match(new RegExp('^('+serialBase+')(?![A-Z0-9-])'))?.[1]||'';
  // Los formatos conocidos tienen longitud exacta; no insertar un prefijo incompleto.
  const allowGeneric=value&&/\d/.test(value)&&!macCode(value)&&!/^(?:HWTC|ZTEG|ALCL|ZTEATV|ZTEY|GZ|48575443|5A544547|53)/.test(value);
  if(label&&allowGeneric&&!(labels.skip.test(lines[i-1]||'')&&!labels.specific.test(line))){addRead(pool.serial,value,3,pass);if(device.model)pool.models.set(value,device);}
  const ztey=text.match(/^(ZTEY(?:[ \t]?[A-Z0-9]){8,14})(?![A-Z0-9])/)?.[1]?.replace(/[ \t]/g,'');
  const known=knownSerial(value)?value
    :knownSerial(ztey)?ztey
      :text.match(/^(ZTEY[A-Z0-9]{3,7}\d{5,8})(?![A-Z0-9])/)?.[1]
      ||text.match(/^(ZTEY[A-Z0-9][ \t]*[A-Z0-9][ \t]*[A-Z0-9][ \t]*[A-Z0-9][ \t]*\d{7,8})(?![A-Z0-9])/)?.[1]?.replace(/[ \t]/g,'')
      ||text.match(/^(GZ\d{3,7}[ \t]+\d{7,11})(?!\d)/)?.[1]?.replace(/[ \t]/g,'')||'';
  if(known && (/^ZTEY[A-Z0-9]{3,7}\d{5,8}$/.test(known)||knownSerial(known))){addRead(pool.serial,known,3,pass);if(device.model)pool.models.set(known,device);}
 }
}
function chooseLabel(pool,expected,strong=false,emtaHint=false) {
 const verified=new Set([...pool.bars].filter(knownSerial));
 if(expected!=='MAC'&&verified.size>1)return null;
 const pick=(map,min=1)=>one(new Set([...map].filter(([value,x])=>x.weight>=min&&(!strong||x.weight>=3||x.passes.size>1||pool.bars.has(value))).map(([v])=>v)));
 const serial=one(verified)||pick(pool.serial);
 const barcodeMacs=[...pool.bars].filter(v=>/^[A-F0-9]{12}$/.test(v));
 // Una MAC acompañada por su etiqueta CM es inequívoca; no requiere dos lecturas OCR.
 const cable=one(new Set([...pool.cable].filter(([value,x])=>x.weight>=3).map(([value])=>value)));
 const mac=pool.cable.size?cable:barcodeMacs.length>1?'':pick(pool.mac);
 const ua=pick(pool.ua);
 const result=(kind,value)=>{
  if(!value)return null;
  const detected=pool.models.get(value)||{};
  const ouiModel=kind==='MAC'?pool.ouiHfc[value.replace(/[^A-F0-9]/g,'').slice(0,6)]:'';
  return {ok:true,kind,value,...(kind==='Serie'&&/^M[A-Z0-9-]+$/.test(value)&&ua?{ua}:{}),...(ouiModel?{model:ouiModel,equipmentType:'EMTA'}:{}),...detected};
 };
 if(expected==='UA')return result('UA',ua);
 if(expected==='Serie')return result('Serie',serial);
 if(expected==='MAC')return result('MAC',mac);
 if(expected!=='equipo')return null;
 if(pool.cable.size)return result('MAC',cable);
 // Una etiqueta de módem con varios MAC no debe devolver otro identificador en su lugar.
 if(barcodeMacs.length>1)return null;
 const serialModel=pool.models.get(serial)||{};
 const emta=emtaHint||pool.emtaDetected||serialModel.equipmentType==='EMTA'||Boolean(mac&&pool.ouiHfc[mac.replace(/[^A-F0-9]/g,'').slice(0,6)]);
 if(emta)return result('MAC',mac);
 return result('Serie',serial)||result('MAC',mac);
}
const runtime=globalThis.chrome?.runtime;
const here=file=>new URL(file,location.href).href;
const OCR_SPACE_KEYS=['\x4b\x38\x32\x36\x39\x39\x37\x32\x31\x31\x38\x38\x39\x35\x37','\x4b\x38\x31\x31\x33\x33\x38\x37\x30\x36\x38\x38\x39\x35\x37'];
let workerPromise=null,processing=false,barReady=false,hfcOuiPromise=null,nativeBarcodeDetectorPromise=null;
async function loadHfcOui(){
 if(!hfcOuiPromise)hfcOuiPromise=(async()=>{
  try{
   const url=runtime?.getURL?runtime.getURL('data/catalogo_equipos_referencia.json'):new URL('../data/catalogo_equipos_referencia.json',location.href).href;
   const response=await fetch(url,{cache:'force-cache'});if(!response.ok)return {};
   const catalog=await response.json();return catalog.ouiHfc&&typeof catalog.ouiHfc==='object'?catalog.ouiHfc:{};
  }catch{return {};}
 })().catch(()=>({}));
 return hfcOuiPromise;
}
function getWorker(){
 if(!workerPromise)workerPromise=(async()=>{
  // Tesseract 5 recibe idioma y OEM primero, y las rutas/opciones como tercer argumento.
  // Pasar el objeto como primer argumento hace que el worker use el CDN predeterminado.
  return await Tesseract.createWorker('eng',Tesseract.OEM.LSTM_ONLY,{
   workerPath:here('worker.min.js'),corePath:here('tesseract-core-simd.wasm.js'),
   langPath:here('./'),workerBlobURL:false,
   cacheMethod:'write'
  });
 })().catch(error=>{workerPromise=null;throw error;});
 return workerPromise;
}
async function processOcrSpace(canvas){
 const max=1200,scale=Math.min(1,max/Math.max(canvas.width,canvas.height));
 let source=canvas;
 if(scale<1){
  const resized=document.createElement('canvas');resized.width=Math.round(canvas.width*scale);resized.height=Math.round(canvas.height*scale);
  resized.getContext('2d').drawImage(canvas,0,0,resized.width,resized.height);source=resized;
 }
 const dataUrl=source.toDataURL('image/jpeg',.85);
 let lastError=null;
 for(const key of OCR_SPACE_KEYS){
  const form=new FormData();
  form.append('base64Image',dataUrl);form.append('language','eng');form.append('isOverlayRequired','false');
  form.append('OCREngine','1');form.append('scale','true');form.append('apikey',key);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),14000);
  try{
   const response=await fetch('https://api.ocr.space/parse/image',{method:'POST',body:form,headers:{apikey:key},signal:controller.signal});
   if(!response.ok)throw new Error(`OCR.Space HTTP ${response.status}`);
   const result=await response.json();
   if(result.IsErroredOnProcessing)throw new Error(String(result.ErrorMessage?.[0]||'OCR.Space rechazó la imagen'));
   const text=String(result.ParsedResults?.[0]?.ParsedText||'');
   if(text)return text;
   lastError=new Error('OCR.Space no encontró texto');
  }catch(error){lastError=error;if(/503/.test(String(error.message)))break;}
  finally{clearTimeout(timer);}
 }
 throw lastError||new Error('OCR.Space no pudo procesar la etiqueta');
}
async function scanWithOcrSpace(pool,image,kind,emtaHint=false){
 try{
  const raw=await processOcrSpace(preprocessCanvasForOCR(image));
  addOcrText(pool,raw,'ocr-space',emtaHint);
  const result=chooseLabel(pool,kind,false,emtaHint);
  return result?{...result,engine:'OCR.Space'}:null;
 }catch{return null;}
}
async function readLabelBars(input,pool,rememberRegions=false,fast=false){
 if(!globalThis.ZXingWASM)return;
 try {
  if(!barReady){
   ZXingWASM.prepareZXingModule({overrides:{locateFile:path=>here(path)}});
   barReady=true;
  }
  const options=fast
   ?{formats:['Code128','Code39','Code93','ITF'],tryHarder:false,tryRotate:false,tryDownscale:false,maxNumberOfSymbols:8}
   :{formats:['Code128','Code39','Code93','ITF'],tryHarder:true,tryRotate:true,tryDownscale:true,maxNumberOfSymbols:16};
  for(const r of await ZXingWASM.readBarcodes(input,options)){
   const v=r.text.trim().toUpperCase();
   if(/^[A-Z0-9-]{7,23}$/.test(v)){
    pool.bars.add(v);
    if(rememberRegions&&/^[A-F0-9]{12}$/.test(v)&&r.orientation===0&&r.position&&!pool.regions.some(region=>region.value===v)){
     pool.regions.push({value:v,pos:r.position});
    }
   }
  }
 } catch { /* Sin lector de barras se sigue usando el OCR local. */ }
}
async function readNativeLabelBars(image,pool,rememberRegions=false){
 if(typeof globalThis.BarcodeDetector!=='function')return false;
 try{
  if(!nativeBarcodeDetectorPromise)nativeBarcodeDetectorPromise=BarcodeDetector.getSupportedFormats().then(formats=>{
   const supported=['code_128','code_39','code_93','itf'].filter(format=>formats.includes(format));
   return supported.length?new BarcodeDetector({formats:supported}):null;
  }).catch(()=>null);
  const detector=await nativeBarcodeDetectorPromise;if(!detector)return false;
  const results=await detector.detect(image);
  for(const result of results){
   const value=String(result.rawValue||'').trim().toUpperCase();
   if(!/^[A-Z0-9-]{7,23}$/.test(value))continue;
   pool.bars.add(value);
   const box=result.boundingBox;
   if(rememberRegions&&/^[A-F0-9]{12}$/.test(value)&&box&&box.width>=box.height&&
      !pool.regions.some(region=>region.value===value)){
    const left=Number.isFinite(box.left)?box.left:box.x,top=Number.isFinite(box.top)?box.top:box.y;
    pool.regions.push({value,pos:{topLeft:{x:left,y:top},topRight:{x:left+box.width,y:top}}});
   }
  }
  return results.length>0;
 }catch{return false;}
}
function regionCanvas(image,x,y,w,h,target){
 const canvas=document.createElement('canvas');
 const scale=Math.min(3,target/w);
 canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
 if(!canvas.width||!canvas.height)return null;
 const ctx=canvas.getContext('2d');
 ctx.filter='grayscale(1) contrast(1.5)';
 ctx.drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height);
 return canvas;
}
async function readCableRegions(worker,image,pool){
 if(!pool.regions.length || pool.regions.length>8)return false;
 for(const {value,pos:{topLeft:l,topRight:r}} of pool.regions){
  const w=r.x-l.x;
  const x=Math.max(0,l.x-Math.round(w*.08));
  const y=Math.max(0,Math.min(l.y,r.y)-Math.round(w*.16));
  const h=Math.max(l.y,r.y)-y+Math.round(w*.025);
  if(w<32||h<10||x>=image.width||y>=image.height)continue;
  const canvas=regionCanvas(image,x,y,Math.min(image.width-x,Math.round(1.16*w)),Math.min(image.height-y,h),1300);
  if(!canvas)continue;
  await worker.setParameters({tessedit_pageseg_mode:'7'});
  const result=await worker.recognize(canvas);
  const txt=result.data.text.normalize('NFKC').toUpperCase().trim();
  const match=txt.match(labels.cable);
  if(!match)continue;
  const printed=macCode(txt.slice(match.index+match[0].length));
  if(printed&&printed!==value)continue;
  // La etiqueta CM sobre su propio código comprueba el tipo de MAC.
  if(printed===value||/\bNODE\s*ID\b/.test(match[0])&&result.data.confidence>=65){
   addRead(pool.cable,value,3,'barcode-label');
   return true;
  }
 }
 return false;
}
function labelCanvas(image,rotation,contrast,sharpen=false){
 const max=Math.max(image.width,image.height);
 const scale=Math.min(2600/max,Math.max(1,1600/max));
 const w=Math.round(image.width*scale),h=Math.round(image.height*scale);
 const canvas=document.createElement('canvas');
 const rad=rotation*Math.PI/180;
 const ax=Math.abs(Math.cos(rad)),ay=Math.abs(Math.sin(rad));
 canvas.width=Math.round(w*ax+h*ay);canvas.height=Math.round(w*ay+h*ax);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);
 ctx.drawImage(image,-w/2,-h/2,w,h);
 if(contrast){
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height), a=pixels.data, hist=new Uint32Array(256);
  for(let i=0;i<a.length;i+=4){
   const gray=(a[i]*77+a[i+1]*150+a[i+2]*29)>>8;
   hist[gray]++;a[i]=a[i+1]=a[i+2]=gray;
  }
  const cut=Math.floor(canvas.width*canvas.height*.009);
  let lo=0,hi=255,acc=0;
  while(lo<254&&(acc+=hist[lo])<cut)lo++;
  acc=0;while(hi>1&&(acc+=hist[hi])<cut)hi--;
  if(hi-lo>30){
   const scale=255/(hi-lo);
   for(let i=0;i<a.length;i+=4)a[i+1]=a[i+2]=a[i]=Math.min(255,Math.max(0,(a[i]-lo)*scale));
  }
  if(sharpen){
   const stride=canvas.width, gray=new Uint8Array(canvas.width*canvas.height);
   for(let i=0,j=0;i<a.length;i+=4,j++)gray[j]=a[i];
   for(let y=1;y<canvas.height-1;y++) for(let x=1;x<stride-1;x++){
    const i=y*stride+x, v=gray[i], blurred=(gray[i-1]+gray[i+1]+gray[i-stride]+gray[i+stride])/4;
    const sharp=Math.min(255,Math.max(0,v+(v-blurred)*1.15));
    a[4*i]=a[4*i+1]=a[4*i+2]=sharp;
   }
  }
  ctx.putImageData(pixels,0,0);
 }
 return canvas;
}
function preprocessCanvasForOCR(source,maxSize=1100){
 const w=source.width,h=source.height;
 const smallTextPass=maxSize<=640;
 // La pasada rápida trabaja con menos píxeles y sin ampliar recortes normales.
 // Las pasadas de respaldo conservan la resolución alta para imágenes difíciles.
 const scale=Math.min(w<(smallTextPass?360:1000)&&h<(smallTextPass?360:1000)?1.5:1,maxSize/Math.max(w,h));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
 const ctx=canvas.getContext('2d',smallTextPass?undefined:{willReadFrequently:true});
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 if(!smallTextPass)try{
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),data=pixels.data;
  for(let i=0;i<data.length;i+=4){
   const gray=.299*data[i]+.587*data[i+1]+.114*data[i+2];
   const enhanced=Math.max(0,Math.min(255,(gray-128)*1.3+128));
   data[i]=data[i+1]=data[i+2]=enhanced;
  }
  ctx.putImageData(pixels,0,0);
 }catch{/* Si el navegador limita getImageData, dejar el original escalado. */}
 return canvas;
}
async function scanMessage({kind,mime,base64,equipmentType=''}){
 if(processing||!['Serie','MAC','UA','equipo'].includes(kind)||typeof base64!=='string'||base64.length>16*1024*1024)return {ok:false};
 processing=true;
 let image;
 try {
  const data=atob(base64);
  if(!data.length||data.length>12*1024*1024)return {ok:false};
  const blob=new Blob([Uint8Array.from(data,c=>c.charCodeAt(0))],{type:mime});
  image=await createImageBitmap(blob);
  const pool=scanCandidates({});
  const emtaHint=String(equipmentType).toUpperCase()==='EMTA';
  const ouiPromise=kind==='MAC'||kind==='equipo'?loadHfcOui():Promise.resolve({});
  let worker;
  try{worker=await getWorker();}
  catch{return await scanWithOcrSpace(pool,image,kind,emtaHint)||{ok:false};}
  // Primero reconocer los caracteres visibles en la selección del usuario.
  // PSM 7 favorece una línea de serie o MAC y evita pasar por lectores de barras.
  const textOnlySeries=kind==='Serie'||kind==='equipo'&&!emtaHint;
  await worker.setParameters({
   tessedit_pageseg_mode:'7',
   tessedit_char_whitelist:textOnlySeries?'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-:/ .':''
  });
  const firstText=await worker.recognize(preprocessCanvasForOCR(image,640));
  addOcrText(pool,firstText.data.text,'text-fast',emtaHint);
  const textResult=chooseLabel(pool,kind,true,emtaHint);
  if(kind==='Serie'&&textResult?.kind==='Serie')return textResult;
  if(kind==='equipo'&&textResult&&(
   emtaHint?textResult.kind==='MAC'&&pool.cable.has(textResult.value)
    :textResult.kind==='Serie'&&knownSerial(textResult.value)||textResult.kind==='MAC'&&pool.cable.has(textResult.value)
  ))return textResult;
  if(kind==='MAC'&&textResult?.kind==='MAC'&&pool.cable.has(textResult.value))return textResult;
  if(kind==='UA'&&textResult?.kind==='UA')return textResult;
  pool.ouiHfc=await ouiPromise;
  // Lectura de códigos solo de respaldo para recortes donde el OCR no encontró texto.
  await readNativeLabelBars(image,pool,true);
  const quickBars=kind==='Serie'||kind==='equipo'&&!emtaHint||kind==='MAC';
  if(kind!=='MAC'||!pool.regions.length)await readLabelBars(blob,pool,true,quickBars);
  if(kind==='MAC'&&!pool.regions.length)await readLabelBars(blob,pool,true,false);
  const barcodeResult=chooseLabel(pool,kind,true,emtaHint);
  if((kind==='Serie'||kind==='equipo')&&barcodeResult?.kind==='Serie'&&knownSerial(barcodeResult.value))return barcodeResult;
  const hfcBarcode=[...pool.bars].some(value=>/^[A-F0-9]{12}$/.test(value)&&pool.ouiHfc[value.slice(0,6)]);
  if(kind==='MAC'||(kind==='equipo'&&(emtaHint||hfcBarcode))){
   await readCableRegions(worker,image,pool);
   const cable=chooseLabel(pool,kind,true,emtaHint);
   if(cable?.kind==='MAC')return cable;
  }
  // OCR de bloque y rotaciones quedan como respaldo para fotos complejas o inclinadas.
  await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});
  const angles=[0,180,90,-90];
  for(const angle of angles){
   const source=angle===0?image:labelCanvas(image,angle,false,false);
   const canvas=preprocessCanvasForOCR(source);
   const result=await worker.recognize(canvas);
   addOcrText(pool,result.data.text,angle,emtaHint);
   const certain=chooseLabel(pool,kind,true,emtaHint);
   if(certain&&(certain.kind==='MAC'||kind==='Serie'&&certain.kind==='Serie')){
    // El MAC solo se confirma con su etiqueta, y se coteja con el código si está disponible.
    if(certain.kind!=='MAC'||pool.cable.has(certain.value)||pool.mac.get(certain.value)?.passes.size>1)return certain;
   }
   if(angle===0&&(kind==='Serie'||kind==='equipo')){
    for(const tilt of [4,-4]){
     const tilted=labelCanvas(image,tilt,true,true);
     await readLabelBars(tilted.getContext('2d').getImageData(0,0,tilted.width,tilted.height),pool);
     const serial=chooseLabel(pool,kind,true,emtaHint);
     if(serial?.kind==='Serie'&&knownSerial(serial.value))return serial;
    }
   }
  }
  // El respaldo en nube se llama solo si el OCR incluido no obtuvo un identificador claro.
  const local=chooseLabel(pool,kind,true,emtaHint);
  if(local)return local;
  return await scanWithOcrSpace(pool,image,kind,emtaHint)||{ok:false};
 }catch{return {ok:false};}
 finally {
  image?.close?.();
  processing=false;
 }
}
if(runtime?.id){
 runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==runtime.id||sender.tab)return false;
  if(message?.action==='lucarioWarmOcrEngine'){
   getWorker().then(()=>respond({ok:true})).catch(()=>respond({ok:false}));return true;
  }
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
