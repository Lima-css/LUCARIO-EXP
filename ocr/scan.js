'use strict';
// Lee solo identificadores del equipo a partir del texto visible (serie y C MAC). No decodifica códigos de barras.
// OCR.Space se usa como respaldo cuando el OCR local no logra un valor confirmado.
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
 return {serial:new Map(),cable:new Map(),mac:new Map(),ua:new Map(),models:new Map(),ouiHfc,emtaDetected:false};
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
   if(!cm){const next=lines[i+1]||'';if(!/\b(?:E?MTA|WAN)\s*MAC\b/.test(next))cm=macCode(next);}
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
  const allowGeneric=value&&/\d/.test(value)&&!macCode(value)&&!/^(?:HWTC|ZTEG|ALCL|ZTEATV|ZTEY|ZTE0|GZ|48575443|5A544547|53)/.test(value);
  if(label&&allowGeneric&&!(labels.skip.test(lines[i-1]||'')&&!labels.specific.test(line))){addRead(pool.serial,value,3,pass);if(device.model)pool.models.set(value,device);}
  const ztey=text.match(/^(ZTEY(?:[ \t]?[A-Z0-9]){8,14})(?![A-Z0-9])/)?.[1]?.replace(/[ \t]/g,'');
  const known=knownSerial(value)?value
    :knownSerial(ztey)?ztey
      :text.match(/^(ZTEY[A-Z0-9]{3,7}\d{5,8})(?![A-Z0-9])/)?.[1]
      ||text.match(/^(ZTEY[A-Z0-9][ \t]*[A-Z0-9][ \t]*[A-Z0-9][ \t]*[A-Z0-9][ \t]*\d{7,8})(?![A-Z0-9])/)?.[1]?.replace(/[ \t]/g,'')
      ||text.match(/^(GZ\d{3,7}[ \t]+\d{7,11})(?!\d)/)?.[1]?.replace(/[ \t]/g,'')||'';
  if(known && (/^ZTEY[A-Z0-9]{3,7}\d{5,8}$/.test(known)||knownSerial(known))){addRead(pool.serial,known,3,pass);if(device.model)pool.models.set(known,device);}
  // Si la etiqueta se leyó mal ("STB SN" -> "STR ™"), un token con formato estricto de serie sigue siendo válido.
  if(!known&&!labels.skip.test(line))for(const token of line.match(/[A-Z0-9]{12,24}/g)||[]){
   if(knownSerial(token)){addRead(pool.serial,token,3,pass);if(device.model)pool.models.set(token,device);}
  }
 }
}
function chooseLabel(pool,expected,strong=false,emtaHint=false) {
 const pick=(map,min=1)=>one(new Set([...map].filter(([value,x])=>x.weight>=min&&(!strong||x.weight>=3||x.passes.size>1)).map(([v])=>v)));
 const serial=pick(pool.serial);
 // Una MAC acompañada por su etiqueta CM es inequívoca; no requiere dos lecturas OCR.
 const cable=one(new Set([...pool.cable].filter(([value,x])=>x.weight>=3).map(([value])=>value)));
 const mac=pool.cable.size?cable:pick(pool.mac);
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
 const serialModel=pool.models.get(serial)||{};
 const emta=emtaHint||pool.emtaDetected||serialModel.equipmentType==='EMTA'||Boolean(mac&&pool.ouiHfc[mac.replace(/[^A-F0-9]/g,'').slice(0,6)]);
 if(emta)return result('MAC',mac);
 return result('Serie',serial)||result('MAC',mac);
}
const runtime=globalThis.chrome?.runtime;
const here=file=>new URL(file,location.href).href;
const OCR_SPACE_KEYS=['\x4b\x38\x32\x36\x39\x39\x37\x32\x31\x31\x38\x38\x39\x35\x37','\x4b\x38\x31\x31\x33\x33\x38\x37\x30\x36\x38\x38\x39\x35\x37'];
let workerPromise=null,processing=false,hfcOuiPromise=null,workerParams='';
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
// Lee el texto visible del recorte sin exigir etiqueta. El tipo de equipo elegido en la interfaz decide
// qué cadenas ambiguas (solo números o hexadecimal) pueden aceptarse; sin ese contexto no se adivinan.
function visibleValue(raw,kind,ouiHfc={}){
 const lines=String(raw||'').normalize('NFKC').toUpperCase().split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!labels.skip.test(l));
 const device=detectDeviceModel(lines.join('\n'));
 if(kind==='MAC'){
  const macs=new Set();
  for(const line of lines){
   if(/\b(?:E?MTA|WAN)\s*MAC\b/.test(line))continue;
   for(const token of line.match(/(?<![A-Z0-9])[A-Z0-9](?:[\s:._-]*[A-Z0-9]){11}(?![A-Z0-9])/g)||[]){const mac=macCode(token);if(mac)macs.add(mac);}
  }
  const mac=one(macs);
  if(!mac)return null;
  const model=ouiHfc[mac.slice(0,6)];
  return {ok:true,kind:'MAC',value:mac,...(model?{model,equipmentType:'EMTA'}:{})};
 }
 if(kind!=='Serie'&&kind!=='equipo')return null;
 // La serie puede salir partida por espacios ("ZTE0H8TT 2408594"): se prueba también la línea compacta.
 const tokens=new Set();
 for(const line of lines)for(const text of new Set([line,line.replace(/\s+/g,'')]))for(const token of text.match(/[A-Z0-9]{8,24}/g)||[])tokens.add(normalizeSerial(token));
 const known=one(new Set([...tokens].filter(knownSerial)));
 // Con un tipo de equipo elegido se acepta una cadena sin formato conocido solo si es lo único que hay en su
 // línea (con una etiqueta SN/S/N/serie opcional delante), tiene letras no hexadecimales y muchos dígitos.
 // Una cadena solo numérica o un MAC nunca se toman como serie, ni un texto cualquiera de la etiqueta.
 const isolated=new Set();
 if(kind==='Serie')for(const line of lines){
  const rest=line.replace(/^(?:[A-Z]{1,4}[\s\/.-]{0,2})?(?:SN|S\/N|S\.N|SERIAL(?:\s*NUMBER)?|SERIE|N[UÚ]MERO\s+DE\s+SERIE)?\s*[:#.=-]*\s*/,'');
  if(/^[A-Z0-9]+(?: [A-Z0-9]+)?$/.test(rest)&&/^[A-Z0-9]{12,24}$/.test(rest.replace(/ /g,'')))isolated.add(normalizeSerial(rest.replace(/ /g,'')));
 }
 const generic=one(new Set([...isolated].filter(t=>(t.match(/\d/g)||[]).length>=7&&/[G-Z]/.test(t)&&!/^[A-F0-9]{12}$/.test(t)&&!KNOWN_PREFIX.test(t))));
 const value=known||generic;
 return value?{ok:true,kind:'Serie',value,...(device.model?device:{})}:null;
}
// Series hexadecimales de 16 caracteres (Huawei 48575443…, ZTE 5A544547…): si el OCR mete o confunde un
// carácter no hexadecimal en la parte variable, se corrige solo cuando el resultado válido es único.
const HEX_CONFUSION={O:'0',Q:'0',D:'0',I:'1',L:'1',S:'5',Z:'2',G:'6',B:'8'};
function repairHexSerial(token){
 const m=/^(48575443|5A544547)([A-Z0-9]{7,10})$/.exec(token);
 if(!m||/^[0-9A-F]+$/.test(m[2])&&m[2].length===8)return token;
 const tail=m[2],options=new Set(),valid=t=>/^[0-9A-F]{8}$/.test(t);
 if(tail.length===8){
  const fixed=[...tail].map(c=>/[0-9A-F]/.test(c)?c:HEX_CONFUSION[c]||c).join('');
  if(valid(fixed))options.add(fixed);
 }else if(tail.length===9){
  for(let i=0;i<9;i++){const t=tail.slice(0,i)+tail.slice(i+1);if(valid(t)&&!/[0-9A-F]/.test(tail[i]))options.add(t);}
 }
 return options.size===1?m[1]+[...options][0]:token;
}
function repairSerialText(text){
 return String(text||'').replace(/[A-Z0-9]{15,18}/gi,t=>{const up=t.toUpperCase(),fixed=repairHexSerial(up);return fixed===up?t:fixed;});
}
// C MAC confirmada: la etiqueta (CMAC, CM MAC, C MAC…) y 12 caracteres hexadecimales válidos en la misma línea.
function labeledMacValue(text){
 const values=new Set();
 for(const line of String(text||'').normalize('NFKC').toUpperCase().split(/\r?\n/)){
  const m=labels.cable.exec(line);
  if(!m||/\b(?:E?MTA|WAN)\b/.test(line.slice(0,m.index)))continue;
  const mac=macCode(line.slice(m.index+m[0].length));
  if(mac)values.add(mac);
 }
 return one(values);
}
function normalizeSerial(token){return /^ZTEO(?=[A-Z0-9]{8,})/.test(token)?'ZTE0'+token.slice(4):token;}
const KNOWN_PREFIX=/^(?:HWTC|ZTE|ALCL|GZ|48575443|5A544547|FHTT|MSTC|CMDC)/;
// ---- OCR de texto visible ----
// Las franjas de barras se borran como imagen antes del OCR porque confunden la segmentación por líneas.
// Nunca se decodifican: el valor sale siempre de los caracteres impresos.
// Gira la imagen un ángulo cualquiera (grados, horario) sobre un lienzo que contiene todo el rectángulo girado,
// de modo que el texto no se recorta en las esquinas.
function meanColor(image){
 const c=document.createElement('canvas');c.width=c.height=8;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,8,8);
 const d=ctx.getImageData(0,0,8,8).data;let r=0,g=0,b=0;
 for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}
 const n=d.length/4;return `rgb(${Math.round(r/n)},${Math.round(g/n)},${Math.round(b/n)})`;
}
function renderRotated(image,angle,scale){
 const sw=image.width*scale,sh=image.height*scale,rad=angle*Math.PI/180;
 const cos=Math.abs(Math.cos(rad)),sin=Math.abs(Math.sin(rad));
 const W=sw*cos+sh*sin,H=sw*sin+sh*cos;
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(W));canvas.height=Math.max(1,Math.round(H));
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 // El relleno de las esquinas usa el brillo medio de la foto (no blanco) para no falsear los umbrales.
 ctx.fillStyle=meanColor(image);ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rad);
 ctx.drawImage(image,-sw/2,-sh/2,sw,sh);
 return canvas;
}
function eraseBarBands(gray,W,H,hist){
 // Bloque con mucha variación horizontal y casi ninguna vertical = franja de barras (aunque esté inclinada).
 const B=Math.max(8,Math.round(Math.max(W,H)/90)),bw=Math.ceil(W/B),bh=Math.ceil(H/B);
 const flag=new Uint8Array(bw*bh);
 for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){
  let gx=0,gy=0,n=0;
  const x1=Math.min(W-1,(bx+1)*B),y1=Math.min(H-1,(by+1)*B);
  for(let y=Math.max(1,by*B);y<y1;y++)for(let x=Math.max(1,bx*B);x<x1;x++){
   const k=y*W+x;gx+=Math.abs(gray[k+1]-gray[k-1]);gy+=Math.abs(gray[k+W]-gray[k-W]);n++;
  }
  if(n&&gx/n>=18&&gx>3.2*gy)flag[by*bw+bx]=1;
 }
 // Varias barras seguidas en horizontal; se dilata un bloque para cubrir los bordes.
 const keep=new Uint8Array(bw*bh);
 for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){
  if(!flag[by*bw+bx])continue;
  let run=1,l=bx-1,r=bx+1;
  while(l>=0&&flag[by*bw+l]){run++;l--;}
  while(r<bw&&flag[by*bw+r]){run++;r++;}
  if(run>=4)keep[by*bw+bx]=1;
 }
 let fill=255,acc=0;
 for(let v=0;v<256;v++){acc+=hist[v];if(acc>=W*H*.9){fill=v;break;}}
 const erase=new Uint8Array(bw*bh);
 for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++)if(keep[by*bw+bx])
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const y=by+dy,x=bx+dx;if(y>=0&&y<bh&&x>=0&&x<bw)erase[y*bw+x]=1;
  }
 for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){
  if(!erase[by*bw+bx])continue;
  for(let y=by*B;y<Math.min(H,(by+1)*B);y++)for(let x=bx*B;x<Math.min(W,(bx+1)*B);x++)gray[y*W+x]=fill;
 }
}
function localThreshold(gray,W,H){
 // Umbral local: el texto oscuro sobre papel queda negro y el fondo uniforme (incluso oscuro) queda blanco.
 const stride=W+1,sum=new Uint32Array(stride*(H+1));
 for(let y=0;y<H;y++){
  let row=0;
  for(let x=0;x<W;x++){row+=gray[y*W+x];sum[(y+1)*stride+x+1]=sum[y*stride+x+1]+row;}
 }
 const r=Math.max(12,Math.round(Math.min(W,H)/8)),out=new Uint8Array(W*H);
 for(let y=0;y<H;y++){
  const y0=Math.max(0,y-r),y1=Math.min(H,y+r+1);
  for(let x=0;x<W;x++){
   const x0=Math.max(0,x-r),x1=Math.min(W,x+r+1);
   const mean=(sum[y1*stride+x1]-sum[y0*stride+x1]-sum[y1*stride+x0]+sum[y0*stride+x0])/((x1-x0)*(y1-y0));
   out[y*W+x]=gray[y*W+x]<mean*.88?0:255;
  }
 }
 return out;
}
// Orientación de la línea impresa. Se trabaja en una imagen pequeña: se binariza con umbral local, se toman los
// centros de los componentes conectados (caracteres y también las franjas de barras, que corren paralelas al
// texto) y se busca la recta sobre la que se alinean más centros (Hough). Las barras no se decodifican; solo
// aportan su posición, que va en la misma dirección que el texto, así no pueden fijar un ángulo perpendicular.
function textComponents(image){
 const k=Math.min(1,360/Math.max(image.width,image.height));
 const w=Math.max(8,Math.round(image.width*k)),h=Math.max(8,Math.round(image.height*k));
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,w,h);
 const px=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
 for(let i=0,j=0;i<px.length;i+=4,j++)gray[j]=(px[i]*77+px[i+1]*150+px[i+2]*29)>>8;
 const bin=localThreshold(gray,w,h),seen=new Uint8Array(w*h),maxArea=w*h*.02,points=[],stack=[];
 for(let start=0;start<bin.length;start++){
  if(bin[start]||seen[start])continue;
  let area=0,sx=0,sy=0;seen[start]=1;stack.push(start);
  while(stack.length){
   const i=stack.pop(),x=i%w,y=(i-x)/w;area++;sx+=x;sy+=y;
   if(x>0&&!bin[i-1]&&!seen[i-1]){seen[i-1]=1;stack.push(i-1);}
   if(x<w-1&&!bin[i+1]&&!seen[i+1]){seen[i+1]=1;stack.push(i+1);}
   if(y>0&&!bin[i-w]&&!seen[i-w]){seen[i-w]=1;stack.push(i-w);}
   if(y<h-1&&!bin[i+w]&&!seen[i+w]){seen[i+w]=1;stack.push(i+w);}
  }
  if(area>=4&&area<=maxArea)points.push([sx/area,sy/area]);
 }
 return {points,w,h};
}
function houghAngle(points,from,to,step,bin=3){
 let best=0,bestScore=-1,total=0;
 for(let deg=from;deg<=to;deg+=step){
  const t=deg*Math.PI/180,sin=Math.sin(t),cos=Math.cos(t),counts=new Map();
  for(const [x,y] of points){const rho=Math.round((-x*sin+y*cos)/bin);counts.set(rho,(counts.get(rho)||0)+1);}
  let score=0;for(const n of counts.values())score+=n*n;
  total+=score;if(score>bestScore){bestScore=score;best=deg;}
 }
 return {angle:best,score:bestScore,contrast:bestScore/(total/Math.max(1,Math.round((to-from)/step)+1))};
}
// Devuelve el giro (grados horarios) que deja el texto horizontal, el giro alternativo de 180° y la
// inclinación residual de cada mitad (perspectiva). Con pocas señales no se gira.
function analyzeOrientation(image){
 try{
  const {points}=textComponents(image);
  if(points.length<8)return {a1:0,a2:180,skew:0};
  const coarse=houghAngle(points,-90,89,3),fine=houghAngle(points,coarse.angle-3,coarse.angle+3,1);
  let phi=fine.angle,a1=-phi;if(a1<=-135)a1+=180;if(a1>135)a1-=180;
  if(Math.abs(a1)<4)a1=0;
  // Inclinación residual en cada mitad del texto ya girado (corrección de perspectiva).
  const r=a1*Math.PI/180,cos=Math.cos(r),sin=Math.sin(r);
  const rot=points.map(([x,y])=>[x*cos-y*sin,x*sin+y*cos]);
  const xs=rot.map(q=>q[0]).sort((m,n)=>m-n),mid=xs[xs.length>>1];
  const left=rot.filter(q=>q[0]<=mid),right=rot.filter(q=>q[0]>mid);
  let skew=0;
  if(left.length>=8&&right.length>=8){
   const l=houghAngle(left,-20,20,1).angle,rr=houghAngle(right,-20,20,1).angle;
   skew=rr-l;
  }
  return {a1,a2:a1>0?a1-180:a1+180,skew:Math.abs(skew)>=4?skew:0};
 }catch{return {a1:0,a2:180,skew:0};}
}
// Perspectiva: cada franja vertical se desplaza según la inclinación local (interpolada entre izquierda y
// derecha) para que las líneas converjan en horizontales.
function correctPerspective(canvas,skewDeg){
 if(!skewDeg)return canvas;
 const W=canvas.width,H=canvas.height,strip=8,slope=Math.tan(skewDeg*Math.PI/180);
 const dy=[];let acc=0;
 for(let x=0;x<W;x+=strip){const t=(x+strip/2)/W-.5;acc-=slope*t*strip;dy.push(acc);}
 const lo=Math.min(...dy),hi=Math.max(...dy),pad=Math.ceil(hi-lo),out=document.createElement('canvas');
 out.width=W;out.height=H+pad;
 const ctx=out.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);
 dy.forEach((d,i)=>ctx.drawImage(canvas,i*strip,0,strip,H,i*strip,Math.round(d-lo),strip,H));
 return out;
}
function sharpen(gray,W,H){
 // Máscara de enfoque con desenfoque de caja 3x3.
 const out=new Uint8Array(gray.length);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let sum=0,n=0;
  for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=W)continue;sum+=gray[yy*W+xx];n++;}}
  const v=gray[y*W+x],r=v+1.2*(v-sum/n);
  out[y*W+x]=r<0?0:r>255?255:r;
 }
 return out;
}
// Borra como imagen los componentes con forma de barra (altos y delgados, o bloques mucho más altos que un
// carácter) una vez el texto está horizontal. No se decodifica nada: solo se limpian píxeles para que el OCR no
// los confunda con letras. Los caracteres (altura típica) y los textos pegados a ellos se conservan.
function eraseBarComponents(gray,W,H,fill=255){
 const bin=localThreshold(gray,W,H),label=new Int32Array(W*H),boxes=[],stack=[];
 for(let start=0;start<bin.length;start++){
  if(bin[start]||label[start])continue;
  const id=boxes.length+1;let minX=W,maxX=0,minY=H,maxY=0,area=0;label[start]=id;stack.push(start);
  while(stack.length){
   const i=stack.pop(),x=i%W,y=(i-x)/W;area++;
   if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
   if(x>0&&!bin[i-1]&&!label[i-1]){label[i-1]=id;stack.push(i-1);}
   if(x<W-1&&!bin[i+1]&&!label[i+1]){label[i+1]=id;stack.push(i+1);}
   if(y>0&&!bin[i-W]&&!label[i-W]){label[i-W]=id;stack.push(i-W);}
   if(y<H-1&&!bin[i+W]&&!label[i+W]){label[i+W]=id;stack.push(i+W);}
  }
  boxes.push({minX,maxX,minY,maxY,area});
 }
 // La altura de carácter se estima sin los componentes que tocan el borde del recorte (restos de barras cortadas).
 const heights=boxes.filter(b=>{const w=b.maxX-b.minX+1,h=b.maxY-b.minY+1;return b.minX>0&&b.minY>0&&b.maxX<W-1&&b.maxY<H-1&&h>=8&&w/h>=.25&&w/h<=1.6;}).map(b=>b.maxY-b.minY+1).sort((a,b)=>a-b);
 if(heights.length<5)return;
 const charH=heights[heights.length>>1],erase=new Uint8Array(boxes.length+1);
 boxes.forEach((b,i)=>{
  const w=b.maxX-b.minX+1,h=b.maxY-b.minY+1;
  if(h>=charH*1.8&&(w/h<.3||h>=charH*2.4))erase[i+1]=1;
 });
 // Se dilata la zona borrada unos píxeles para quitar también el borde suavizado de cada barra.
 const mask=new Uint8Array(W*H),r=Math.max(2,Math.round(charH*.12));
 for(let i=0;i<label.length;i++)if(label[i]&&erase[label[i]])mask[i]=1;
 const horiz=new Uint8Array(W*H);
 for(let y=0;y<H;y++){let last=-1e9;for(let x=0;x<W;x++){if(mask[y*W+x])last=x;if(x-last<=r)horiz[y*W+x]=1;}
  last=1e9;for(let x=W-1;x>=0;x--){if(mask[y*W+x])last=x;if(last-x<=r)horiz[y*W+x]=1;}}
 for(let x=0;x<W;x++){let last=-1e9;for(let y=0;y<H;y++){if(horiz[y*W+x])last=y;if(y-last<=r)gray[y*W+x]=fill;}
  last=1e9;for(let y=H-1;y>=0;y--){if(horiz[y*W+x])last=y;if(last-y<=r)gray[y*W+x]=fill;}}
}
function finishCanvas(canvas,{contrast=false,local=false,bars=true,sharp=false}={}){
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const W=canvas.width,H=canvas.height,pixels=ctx.getImageData(0,0,W,H),a=pixels.data;
 const gray=new Uint8Array(W*H),hist=new Uint32Array(256);
 for(let i=0,j=0;i<a.length;i+=4,j++){const v=(a[i]*77+a[i+1]*150+a[i+2]*29)>>8;gray[j]=v;hist[v]++;}
 if(contrast){
  const cut=Math.floor(W*H*.009);let lo=0,hi=255,acc=0;
  while(lo<254&&(acc+=hist[lo])<cut)lo++;
  acc=0;while(hi>1&&(acc+=hist[hi])<cut)hi--;
  if(hi-lo>30){
   const k=255/(hi-lo);hist.fill(0);
   for(let j=0;j<gray.length;j++){const v=Math.min(255,Math.max(0,(gray[j]-lo)*k));gray[j]=v;hist[v|0]++;}
  }
 }
 if(bars==='cc'){
  // Se rellena con el nivel del papel (percentil 75), no con blanco, para no alterar el umbral local.
  let acc=0,paper=255;const target=W*H*.75;for(let v=0;v<256;v++){acc+=hist[v];if(acc>=target){paper=v;break;}}
  eraseBarComponents(gray,W,H,paper);
 }
 else if(bars)eraseBarBands(gray,W,H,hist);
 if(sharp)gray.set(sharpen(gray,W,H));
 const final=local?localThreshold(gray,W,H):gray;
 for(let i=0,j=0;i<a.length;i+=4,j++)a[i]=a[i+1]=a[i+2]=final[j];
 ctx.putImageData(pixels,0,0);
 return canvas;
}
function textCanvas(image,{angle=0,max=1000,contrast=false,local=false,bars=true,zoom=2,sharp=false,skew=0}={}){
 const scale=Math.min(zoom,max/Math.max(image.width,image.height));
 const base=correctPerspective(renderRotated(image,angle,scale),skew);
 const canvas=finishCanvas(base,{contrast,local,bars,sharp});
 canvas.lcScale=scale;canvas.lcAngle=angle;
 return canvas;
}
async function recognizeText(worker,canvas,psm){
 const params=String(psm);
 if(workerParams!==params){await worker.setParameters({tessedit_pageseg_mode:params,tessedit_char_whitelist:''});workerParams=params;}
 return (await worker.recognize(canvas)).data;
}
// Flujo de lectura: una pasada rápida y, si hace falta, pasadas distintas hasta lograr un valor fiable.
// Un valor se muestra si su palabra tiene confianza suficiente o si dos pasadas distintas coinciden;
// un valor dudoso de una sola pasada no se devuelve. Se lee solo texto: no hay lectura de códigos de barras.
// Primero las pasadas baratas en la orientación estimada; los giros alternativos (180°, ±90°) se prueban antes
// que las variantes costosas (realce, enfoque), y solo si no hubo una serie o C MAC válida, sea cual sea la
// confianza. psm 11 (texto disperso) encuentra la línea aunque haya franjas de barras.
// 'a1' = giro estimado, 'a2' = giro estimado + 180°, 'p90'/'m90' = giro estimado ± 90°.
const STAGE_TEMPLATES=[
 {at:'a1',max:1000,bars:'cc'},
 {at:'a1',max:1000,bars:'cc',local:true},
 {at:'a2',max:1000,bars:'cc',local:true},
 {at:'a1',max:1400,bars:'cc',contrast:true,zoom:3},
 {at:'a2',max:1000,bars:'cc'},
 {at:'a1',max:1200,bars:'cc',psm:11},
 {at:'a1',max:1000,bars:false},
 {at:'a1',max:1000},
 {at:'a1',max:1000,local:true},
 {at:'a2',max:1400,bars:false,contrast:true,zoom:3},
 {at:'p90',max:1000,bars:false},{at:'m90',max:1000,bars:false},
 {at:'a1',max:1400,bars:false,contrast:true,sharp:true,zoom:3},
 {at:'a1',max:1200,bars:false,local:true,sharp:true,zoom:3},
 {at:'a2',max:1200,bars:false,psm:11},{at:'p90',max:1200,bars:false,psm:11},{at:'m90',max:1200,bars:false,psm:11},
 {at:'a2',max:1400,bars:false,contrast:true,sharp:true,zoom:3}
];
function buildStages(image){
  const o=analyzeOrientation(image);const wrap=a=>a>180?a-360:a<=-180?a+360:a;
 const angles={a1:o.a1,a2:o.a2,p90:wrap(o.a1+90),m90:wrap(o.a1-90)};
 return STAGE_TEMPLATES.map(({at,...rest})=>({...rest,angle:angles[at],skew:at==='a1'||at==='a2'?o.skew:0}));
}
// Tiempo máximo de pasadas locales (ms). Tesseract no se interrumpe mientras corre, así que antes de cada
// pasada se comprueba que cabe (duración de la pasada más lenta vista hasta ahora).
const LOCAL_BUDGET_MS=4500;
// Umbral empírico (confianza 0-100 de Tesseract para la palabra del valor).
const MIN_WORD_CONFIDENCE=80;
function wordConfidence(data,value){
 const norm=t=>String(t||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/O/g,'0');
 const target=norm(value),parts=(data.words||[]).filter(w=>{const t=norm(w.text);return t.length>=3&&target.includes(t);});
 return parts.length?Math.min(...parts.map(w=>w.confidence)):0;
}
async function scanMessage({kind,mime,base64,equipmentType=''}){
 if(processing||!['Serie','MAC','UA','equipo'].includes(kind)||typeof base64!=='string'||base64.length>16*1024*1024)return {ok:false};
 processing=true;
 let image,ouiHfc={};
 try {
  const data=atob(base64);
  if(!data.length||data.length>12*1024*1024)return {ok:false};
  const blob=new Blob([Uint8Array.from(data,c=>c.charCodeAt(0))],{type:mime});
  image=await createImageBitmap(blob);
  const emtaHint=String(equipmentType).toUpperCase()==='EMTA';
  const ouiPromise=kind==='MAC'||kind==='equipo'?loadHfcOui():Promise.resolve({});
  let worker;
  try{worker=await getWorker();}
  catch{return await scanWithOcrSpace(scanCandidates({}),image,kind,emtaHint)||{ok:false};}
  ouiHfc=await ouiPromise;
  // Un valor es utilizable si cumple las reglas existentes de serie ONT, C MAC de EMTA y UA.
  const usable=r=>Boolean(r)&&(
   kind==='Serie'?r.kind==='Serie'
   :kind==='UA'?r.kind==='UA'
   :kind==='MAC'?r.kind==='MAC'
   :emtaHint?r.kind==='MAC'
   :r.kind==='Serie'&&knownSerial(r.value)||r.kind==='MAC');
  // Un recorte de una sola línea se lee como línea (PSM 7); uno de varias líneas, como bloque (PSM 6).
  // La orientación y la inclinación se estiman una vez en una imagen pequeña (buildStages).
  const stages=buildStages(image);
  const votes=new Map(),started=performance.now();
  let confidence=0,slowest=0;
  for(const [index,st] of stages.entries()){
   if(index>0&&performance.now()-started+slowest>LOCAL_BUDGET_MS)break;
   // Girar solo si el texto en posición normal no se entiende; el realce solo si hay texto legible.
   if(st.minConfidence&&confidence<st.minConfidence)continue;
   const canvas=textCanvas(image,st);
   const t0=performance.now();
   const result=await recognizeText(worker,canvas,st.psm||(canvas.width/canvas.height>=6?7:6));
   slowest=Math.max(slowest,performance.now()-t0);
   confidence=Math.max(confidence,result.confidence||0);
   const pool=scanCandidates(ouiHfc);
   const text=repairSerialText(result.text);
   addOcrText(pool,text,'text'+index,emtaHint);
   let read=chooseLabel(pool,kind,true,emtaHint);
   const seen_=visibleValue(text,kind,ouiHfc);
   if(usable(seen_)&&(!usable(read)||(seen_.kind==='Serie'&&knownSerial(seen_.value)&&!knownSerial(read.value))))read=seen_;
   if(!usable(read))continue;
   if(read.kind==='Serie')read={...read,value:normalizeSerial(read.value)};
   // La aceptación inmediata por etiqueta + OUI solo vale con texto casi derecho; si la foto está girada o en
   // perspectiva se aplican las reglas normales (confianza o dos pasadas).
   const upright=Math.abs(st.angle%180)<=15&&!st.skew;
   if(upright&&read.kind==='MAC'&&ouiHfc[read.value.slice(0,6)]&&labeledMacValue(text)===read.value)return read;
   if(wordConfidence(result,read.value)>=MIN_WORD_CONFIDENCE)return read;
   const seen=(votes.get(read.value)||0)+1;votes.set(read.value,seen);
   if(seen>=2)return read;
  }
  // Fotos difíciles: respaldo en nube. Un valor local dudoso no se devuelve.
  return await scanWithOcrSpace(scanCandidates(ouiHfc),image,kind,emtaHint)||{ok:false};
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
