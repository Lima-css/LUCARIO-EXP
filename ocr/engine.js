'use strict';
// Motor OCR de LUCARIO: adaptación fiel del flujo de plantillas-extension (MIT, ver THIRD_PARTY_NOTICES.md).
// Flujo: OCR.Space con la imagen seleccionada → extractores por tipo de equipo (resolveTargetedExtraction).
// Si OCR.Space no responde, usa Tesseract local como respaldo. No hay lectura de códigos de barras.
// El texto reconocido y la tecnología se devuelven a la página para uso interno; no se muestran.
const runtime=globalThis.chrome?.runtime;
const here=file=>new URL(file,location.href).href;
let workerPromise=null,hfcOuiPromise=null,busy=false,OUI_HFC={},CURRENT_TECH='';
async function loadHfcOui(){
 if(!hfcOuiPromise)hfcOuiPromise=(async()=>{
  try{
   const url=runtime?.getURL?runtime.getURL('data/catalogo_equipos_referencia.json'):new URL('../data/catalogo_equipos_referencia.json',location.href).href;
   const response=await fetch(url,{cache:'force-cache'});if(!response.ok)return {};
   const catalog=await response.json();return catalog.ouiHfc&&typeof catalog.ouiHfc==='object'?catalog.ouiHfc:{};
  }catch{return {};}
 })();
 OUI_HFC=await hfcOuiPromise;return OUI_HFC;
}
// Equivalentes de las funciones de la página de Plantillas que usan los extractores.
window.resolverModeloHfcPorMac=mac=>OUI_HFC[String(mac||'').replace(/[^0-9A-F]/gi,'').slice(0,6).toUpperCase()]||'';
window.getCurrentTech=()=>CURRENT_TECH;
function getWorker(){
 if(!workerPromise)workerPromise=Tesseract.createWorker('spa+eng',Tesseract.OEM.LSTM_ONLY,{
  workerPath:here('vendor/tesseract/worker.min.js'),corePath:here('vendor/tesseract/tesseract-core-simd.wasm.js'),langPath:here('models/'),workerBlobURL:false,cacheMethod:'write'
 }).catch(error=>{workerPromise=null;throw error;});
 return workerPromise;
}
// ---- preprocessCanvasForOCR (plantillas-extension) ----
function preprocessCanvasForOCR(sourceCanvas, binarize=false){
 const w=sourceCanvas.width,h=sourceCanvas.height;
 const scale=binarize?Math.min(3.0,Math.max(1.0,2400/Math.max(w,h))):((w<1200&&h<1200)?Math.min(2.0,1400/Math.max(w,h)):1.0);
 const targetW=Math.round(w*scale),targetH=Math.round(h*scale);
 const canvas=document.createElement('canvas');canvas.width=targetW;canvas.height=targetH;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(sourceCanvas,0,0,targetW,targetH);
 const imgData=ctx.getImageData(0,0,targetW,targetH),d=imgData.data;
 for(let i=0;i<d.length;i+=4){
  const gray=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
  let enhanced=(gray-128)*1.3+128;
  if(enhanced<0)enhanced=0;if(enhanced>255)enhanced=255;
  d[i]=d[i+1]=d[i+2]=enhanced;
 }
 if(binarize){
  // Umbral de Otsu sobre el gris ya contrastado: texto negro sobre fondo claro.
  const n=targetW*targetH,hist=new Uint32Array(256);
  for(let i=0;i<d.length;i+=4)hist[d[i]]++;
  let sum=0;for(let t=0;t<256;t++)sum+=t*hist[t];
  let sumB=0,wB=0,best=-1,thr=128;
  for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=n-wB;if(!wF)break;sumB+=t*hist[t];const mB=sumB/wB,mF=(sum-sumB)/wF;const between=wB*wF*(mB-mF)*(mB-mF);if(between>best){best=between;thr=t;}}
  for(let i=0;i<d.length;i+=4){const v=d[i]>thr?255:0;d[i]=d[i+1]=d[i+2]=v;}
 }
 ctx.putImageData(imgData,0,0);
 return canvas;
}
// ---- Extractores y resolución por tipo (plantillas-extension, sin cambios de lógica) ----
function normalizeHexMac(raw) {
if (!raw) return '';
const clean = String(raw).replace(/[oO]/g, '0').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
if (clean.length !== 12 || !/^[0-9A-F]{12}$/.test(clean)) return '';
return clean.match(/.{1,2}/g).join(':');
}
function extractEmtaCmMac(rawText, allowBareFallback = false) {
if (!rawText) return '';
const text = String(rawText).toUpperCase();
const macTokenRe = /([0-9A-FO]{2}(?:[:.\- \t]?[0-9A-FO]{2}){5}|[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}|[0-9A-FO]{12})/i;
const lines = text.split(/[\r\n]+/);
const cmMacMatch = text.match(
/(?:CM[\s._-]*MAC|CMAC|HFC[\s._-]*MAC|CABLE\s*MODEM\s*MAC|RF[\s._-]*MAC)(?:\s*\([^)\n]{1,30}\))?\s*[:;#=\-]?\s*([0-9A-FO]{2}(?:[:.\- \t]?[0-9A-FO]{2}){5}|[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}|[0-9A-FO]{12})/i
);
if (cmMacMatch) {
const fmt = normalizeHexMac(cmMacMatch[1]);
if (fmt) return fmt;
}
for (let i = 0; i < lines.length; i++) {
const line = lines[i];
if (/\b(?:CM[\s._-]*MAC|CMAC|HFC[\s._-]*MAC|CABLE\s*MODEM\s*MAC|RF[\s._-]*MAC)\b/i.test(line)) {
const m = line.match(macTokenRe) || (lines[i + 1] ? lines[i + 1].match(macTokenRe) : null);
if (m) {
const fmt = normalizeHexMac(m[1]);
if (fmt) return fmt;
}
}
}
const nonAuxText = lines
.filter(line => !/\b(?:E?MTA|VOICE|TEL(?:EFONIA)?|VOIP|WAN|CPE|GATEWAY|GW|ROUTER|ETH(?:ERNET)?|USB|LAN|WIFI|WLAN|HOST)[\s._-]*MAC\b/i.test(line))
.join('\n');
const genMacMatch = nonAuxText.match(
/(?:^|[\s\n])MAC(?:\s*ADD(?:RESS)?)?(?:\s*\([^)\n]{1,30}\))?\s*[:;#=\-]?\s*([0-9A-FO]{2}(?:[:.\- \t]?[0-9A-FO]{2}){5}|[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}|[0-9A-FO]{12})/i
);
if (genMacMatch) {
const fmt = normalizeHexMac(genMacMatch[1]);
if (fmt) return fmt;
}
const allMacCandidates = nonAuxText.match(/\b(?:[0-9A-FO]{2}[:-]){5}[0-9A-FO]{2}\b|\b[0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4}\b|\b[0-9A-FO]{12}\b/g) || [];
const hfcMatches = [];
for (const cand of allMacCandidates) {
const fmt = normalizeHexMac(cand);
if (fmt && typeof window.resolverModeloHfcPorMac === 'function' && window.resolverModeloHfcPorMac(fmt)) {
hfcMatches.push(fmt);
}
}
if (hfcMatches.length > 0) {
hfcMatches.sort((a, b) => (BigInt('0x' + a.replace(/:/g, '')) < BigInt('0x' + b.replace(/:/g, '')) ? -1 : 1));
return hfcMatches[0];
}
const sepMatch = nonAuxText.match(/\b([0-9A-FO]{2}[:-][0-9A-FO]{2}[:-][0-9A-FO]{2}[:-][0-9A-FO]{2}[:-][0-9A-FO]{2}[:-][0-9A-FO]{2})\b/);
if (sepMatch) {
const fmt = normalizeHexMac(sepMatch[1]);
if (fmt) return fmt;
}
const ciscoMatch = nonAuxText.match(/\b([0-9A-FO]{4}\.[0-9A-FO]{4}\.[0-9A-FO]{4})\b/);
if (ciscoMatch) {
const fmt = normalizeHexMac(ciscoMatch[1]);
if (fmt) return fmt;
}
const bareMatches = nonAuxText.match(/\b([0-9A-F]{12})\b/g) || [];
for (const candidate of bareMatches) {
if (/[A-F]/.test(candidate)) {
const fmt = normalizeHexMac(candidate);
if (fmt) return fmt;
}
}
if (allowBareFallback) {
const ocrOMatches = nonAuxText.match(/\b([0-9A-FO]{12})\b/g) || [];
for (const candidate of ocrOMatches) {
const fmt = normalizeHexMac(candidate);
if (fmt) return fmt;
}
}
return '';
}
const HFC_TEXT_MODEL_MATCHERS = [
{ model: 'FAST3890V3 CM',   re: /(?:F[@A]ST|FAST)\s*3890(?:\s*V3)?\b/i },
{ model: 'FAST3686V2.2 CM', re: /(?:F[@A]ST|FAST)\s*3686\s*V2[.\s]*2\b/i },
{ model: 'F@ST3686 CM',     re: /(?:F[@A]ST|FAST)\s*3686\b/i },
{ model: 'CGA4233CLP2 CM',  re: /\bCGA\s*4233(?:CLP2)?\b/i },
{ model: 'CGA2121 CM',      re: /\bCGA\s*2121\b/i },
{ model: 'TG3442A CM',      re: /\bTG\s*3442A?\b/i },
{ model: 'TG2482AL CM',     re: /\bTG\s*2482(?:AL)?\b/i },
{ model: 'Infinity601 CM',  re: /\bINFINITY\s*601\b/i },
{ model: 'TG862A',          re: /\bTG\s*862A\b/i },
{ model: 'TG862G',          re: /\bTG\s*862G?\b/i },
{ model: 'DPC3928S',        re: /\bDPC\s*3928S?\b/i },
{ model: 'DPQ3925',         re: /\bDPQ\s*3925\b/i },
{ model: 'TC7300',          re: /\bTC\s*7300\b/i },
{ model: 'DPC3940L',        re: /\bDPC\s*3940L?\b/i }
];
function extractEmtaSuite(rawText, allowBareFallback = false) {
const out = { cmMac: '', mtaMac: '', wanMac: '', model: '' };
if (!rawText) return out;
const text = String(rawText).toUpperCase();
out.cmMac = extractEmtaCmMac(rawText, allowBareFallback);
if (!out.cmMac) return out;
if (typeof window.resolverModeloHfcPorMac === 'function') {
out.model = window.resolverModeloHfcPorMac(out.cmMac);
}
if (!out.model) {
for (const item of HFC_TEXT_MODEL_MATCHERS) {
if (item.re.test(text)) {
out.model = item.model;
break;
}
}
}
if (typeof window.calcularMacsAuxiliaresEmta === 'function') {
const calc = window.calcularMacsAuxiliaresEmta(out.cmMac, out.model);
out.cmMac = calc.cmMac || out.cmMac;
out.mtaMac = calc.mtaMac || '';
out.wanMac = calc.wanMac || '';
if (!out.model && calc.model) out.model = calc.model;
} else {
const cleanHex = out.cmMac.replace(/[^0-9A-F]/gi, '').toUpperCase();
if (cleanHex.length === 12) {
const base = BigInt('0x' + cleanHex);
const mask = 0xFFFFFFFFFFFFn;
const fmt = (n) => ((base + BigInt(n)) & mask).toString(16).toUpperCase().padStart(12, '0').match(/.{1,2}/g).join(':');
const mtaOffset = /SAGEMCOM|F[@A]ST\s*3686|F[@A]ST\s*3890/i.test(out.model || '') ? 3 : 1;
const wanOffset = /INFINITY\s*601/i.test(out.model || '') ? 3 : 2;
out.mtaMac = fmt(mtaOffset);
out.wanMac = fmt(wanOffset);
}
}
return out;
}
const ONT_MODEL_MATCHERS = [
{ model: 'HG8145X6-10',   brand: 'huawei', re: /(?:[HE]G)?8145\s*X6\s*[-–]?\s*10\b|\bX6\s*[-–]?\s*10\b/i },
{ model: 'HG8145X6-13',   brand: 'huawei', re: /(?:[HE]G)?8145\s*X6\s*[-–]?\s*13\b|\bX6\s*[-–]?\s*13\b/i },
{ model: 'HG8245W5-6T',   brand: 'huawei', re: /(?:[HE]G)?8245\s*W5(?:\s*[-–]?\s*6T)?\b|\bW5\s*[-–]?\s*6T\b/i },
{ model: 'HG8145V5',      brand: 'huawei', re: /(?:[HE]G)?8145\s*V5\b/i },
{ model: 'F6600PV9.0.12', brand: 'zte',    re: /\bF6600\s*P?(?:V9[.\s]*0[.\s]*12)?\b|\b6600P\b/i },
{ model: 'F680V6.0.08',   brand: 'zte',    re: /\bF680(?:V6[.\s]*0[.\s]*08)?\b/i },
{ model: 'F@ST5670v2',    brand: null,     re: /(?:F[@A]ST|FAST)\s*5670(?:\s*V2)?\b|\b5670V2\b/i }
];
function extractOntData(rawText, allowBareFallback = false) {
const out = { serial: '', model: '', brand: null };
if (!rawText) return out;
const text = String(rawText).toUpperCase();
for (const item of ONT_MODEL_MATCHERS) {
if (item.re.test(text)) {
out.model = item.model;
out.brand = item.brand;
break;
}
}
const hexGponMatch = text.match(/\b((?:48575443|5A544547)[0-9A-FO]{8})\b/);
if (hexGponMatch) {
out.serial = hexGponMatch[1].replace(/O/g, '0');
} else {
const vendorGponMatch = text.match(/\b((?:HWTC|ZTEG|FHTT|ALCL|MSTC|CMDC)[0-9A-Z]{6,14})\b/);
if (vendorGponMatch) {
out.serial = vendorGponMatch[1];
} else {
const labeledSnMatch = text.match(/(?:GPON[\s._-]*S\/?N|PON[\s._-]*S\/?N|ONT[\s._-]*S\/?N|S\/?N|SN|SERIAL)[:\s;#=-]*([0-9A-Z]{8,20})\b/);
if (labeledSnMatch) {
out.serial = labeledSnMatch[1].replace(/\s+/g, '');
} else if (allowBareFallback) {
const lines = text.split(/[\r\n]+/).map(l => l.replace(/\s+/g, '')).filter(l => /^[0-9A-Z]{8,20}$/.test(l));
const firstCandidate = lines.find(l => l !== out.model.replace(/[^0-9A-Z]/g, ''));
if (firstCandidate) out.serial = firstCandidate;
}
}
}
if (out.serial) {
if (/^(?:48575443|HWTC)/.test(out.serial)) out.brand = 'huawei';
else if (/^(?:5A544547|ZTEG)/.test(out.serial)) out.brand = 'zte';
}
return out;
}
function extractDecoData(rawText, selectedModel = '', isPlantillaEmta = false, allowBareFallback = false) {
const out = { mode: '', serial: '', model: '', ua: '' };
if (!rawText) return out;
const text = String(rawText).toUpperCase();
let textModel = '';
if (/\bB866V2\s*[-_]?\s*H\b/.test(text)) textModel = 'B866V2-H';
else if (/\bB866V2\b/.test(text)) textModel = 'B866V2';
else if (/\bSEI\s*800(?:\s*AMX(?:PE)?)?\b/.test(text)) textModel = 'SEI800AMXPE';
else if (/\bVSB\s*3918\b/.test(text)) textModel = 'VSB3918';
else if (/\bDCX\s*525\b/.test(text)) textModel = 'DCX525';
else if (/\bDTA\s*101\b/.test(text)) textModel = 'DTA 101';
else if (/\bDCX\s*700\b/.test(text)) textModel = 'DCX700';
const effModel = selectedModel || textModel;
const explicitIptvSelected = ['B866V2-H', 'B866V2', 'SEI800AMXPE', 'VSB3918'].includes(selectedModel) || textModel === 'VSB3918';
const isHfcDeco = ['DCX525', 'DTA 101', 'DCX700'].includes(effModel) || (isPlantillaEmta && !explicitIptvSelected);
if (isHfcDeco) {
out.mode = 'deco_emta';
out.model = ['DCX525', 'DTA 101', 'DCX700'].includes(textModel) ? textModel : selectedModel;
const uaMatch = rawText.match(/(?:^|\b)(?:U\.?[ \t]*\/?[ \t]*A\.?|UNIT[ \t]+ADD(?:RESS)?)[:;#=\-\s]*([0-9A-Za-z]{2,6}(?:[ \t-][0-9A-Za-z]{2,6}){1,5}|[0-9A-Za-z]{10,24})(?=$|[ \t,;.\r\n])/im);
if (uaMatch) {
out.ua = uaMatch[1].trim().replace(/\s*-\s*/g, '-').replace(/\s+/g, '-').toUpperCase();
}
// La UA de los decos HD HFC son 16 dígitos. Si la lectura no los da, se repara la línea "UA".
if (!/^\d{16}$/.test(out.ua.replace(/-/g, ''))) {
const line = text.match(/(?:^|[\r\n])[^\r\n]*?\bU\.?[ \t]*\/?[ \t]*A\b\.?[ \t]*[:;#=\-]?([^\r\n]+)/);
const digits = line ? line[1].replace(/[OQD]/g, '0').replace(/[IL|]/g, '1').replace(/[^0-9]/g, '') : '';
if (digits.length === 16) out.ua = digits;
}
const hostMatch = text.match(/(?:H[O0]ST[\s._-]*(?:S\/?[NM]|5\/?N|SERIAL(?:\s*NO\.?)?)|H\/?S\/?N|HSN)[:\s;#=-]*([0-9A-Z][0-9A-Z\-]{5,22})/);
// Serie de estos decos: "M" + 11 caracteres. El OCR suele meter espacios o signos en medio.
const hostLine = text.match(/(?:H[O0]ST[\s._-]*S[\/.]?[\s]?N|\bS\/?N)[ \t]*[:;#=]?([^\r\n]+)/);
const hostClean = hostLine ? hostLine[1].replace(/[^0-9A-Z]/g, '') : '';
if (/^M[0-9A-Z]{11}$/.test(hostClean)) {
out.serial = hostClean;
} else if (hostMatch) {
out.serial = hostMatch[1].replace(/[\s-]+/g, '');
} else if (allowBareFallback) {
const lines = text.split(/[\r\n]+/).filter(l => !/MAC|STB|\bU\/?A\b/.test(l)).map(l => l.replace(/\s+/g, '')).filter(l => /^[0-9A-Z]{7,20}$/.test(l) && /\d{3}/.test(l));
const cleanUa = out.ua.replace(/[^0-9A-Z]/g, '');
const candidate = lines.find(l => l !== cleanUa && !/^U\/?A/.test(l));
if (candidate) out.serial = candidate;
}
// Es mejor dejar un campo vacío que rellenarlo con una lectura errónea:
// UA de deco HD = 16 dígitos que empiezan en 0000; serie que empieza en M = M + 5 dígitos + 6 caracteres.
if (!/^0000\d{12}$/.test(out.ua.replace(/-/g, ''))) out.ua = '';
if (/^M/.test(out.serial) && !/^M\d{5}[0-9A-Z]{6}$/.test(out.serial)) out.serial = '';
return out;
}
const isZteDeco = (effModel === 'B866V2-H') ||
(effModel === 'B866V2' && /\bZTE[0-9A-Z]{6,22}\b/.test(text)) ||
(!effModel && /\bZTE[0-9A-Z]{6,22}\b/.test(text));
if (isZteDeco) {
out.mode = 'deco_zte';
out.model = selectedModel || (textModel === 'B866V2-H' || textModel === 'B866V2' ? textModel : 'B866V2-H');
const zteMatch = text.match(/\b(ZTE[0-9A-Z]{6,22})\b/);
if (zteMatch) {
out.serial = zteMatch[1];
} else {
const misreadZte = text.match(/\b2TE([0-9A-Z]{6,22})\b/);
if (misreadZte) {
out.serial = 'ZTE' + misreadZte[1];
} else if (allowBareFallback) {
const lines = text.split(/[\r\n]+/).map(l => l.replace(/\s+/g, '')).filter(l => /^Z?TE[0-9A-Z]{6,20}$/.test(l));
if (lines[0]) out.serial = lines[0].startsWith('ZTE') ? lines[0] : 'Z' + lines[0];
}
}
return out;
}
if (effModel === 'VSB3918') {
out.mode = 'deco_vsb';
out.model = 'VSB3918';
const claroSn = text.match(/CLARO[\s._-]*S\/?[NI][:\s;#=-]*(SGC[0-9A-Z]{6,22})\b/) || text.match(/\b(SGC[0-9A-Z]{6,22})\b/);
if (claroSn) out.serial = claroSn[1];
return out;
}
out.mode = 'deco_gz';
out.model = selectedModel || (textModel || 'SEI800AMXPE');
const stbGzMatch = text.match(/(?:STB[\s._-]*(?:S\/?N|SN|5N|SERIAL)|S\/?N|SN)[:\s;#=-]*(GZ[0-9A-Z]{6,22})\b/);
if (stbGzMatch) {
out.serial = stbGzMatch[1];
} else {
const gzMatch = text.match(/\b(GZ[0-9A-Z]{6,22})\b/);
if (gzMatch) {
out.serial = gzMatch[1];
} else {
const stbSnMatch = text.match(/STB[\s._-]*(?:S\/?N|SN|5N|SERIAL)[:\s;#=-]*([0-9A-Z]{8,22})\b/);
if (stbSnMatch) {
out.serial = stbSnMatch[1];
} else if (allowBareFallback) {
const lines = text.split(/[\r\n]+/).map(l => l.replace(/\s+/g, '')).filter(l => /^[0-9A-Z]{8,22}$/.test(l));
if (lines[0]) out.serial = lines[0];
}
}
}
return out;
}
function extractRepeaterData(rawText, selectedModel = '', allowBareFallback = false) {
const out = { brand: null, serial: '', model: '' };
if (!rawText) return out;
const text = String(rawText).toUpperCase();
const selUpper = (selectedModel || '').toUpperCase();
let brand = null;
if (selUpper.includes('ZTE')) brand = 'zte';
else if (selUpper.includes('HUAWEI')) brand = 'huawei';
else if (/\bD[\s._\/-]*(?:S\/?N|SN|5N)\b|\bZXHN\b|\bH3601P\b|\bZTE[0-9A-Z]{6,}/i.test(text)) brand = 'zte';
else if (/\b(?:HUAWEI|K562E|48575443|HWTC)\b/i.test(text)) brand = 'huawei';
if (brand === 'zte') {
out.brand = 'zte';
out.model = 'REPETIDOR ZXHN H3601P 180000528400 ZTE';
const dsnMatch = text.match(/\bD[\s._\/-]*(?:S\/?N|SN|5N)\b[:\s;#=-]*([0-9A-Z]{8,24})\b/);
if (dsnMatch) {
out.serial = dsnMatch[1];
} else {
const zteMatch = text.match(/\b(ZTE[0-9A-Z]{6,22})\b/);
if (zteMatch) {
out.serial = zteMatch[1];
} else if (allowBareFallback) {
const lines = text.split(/[\r\n]+/).map(l => l.replace(/\s+/g, '')).filter(l => /^[0-9A-Z]{8,24}$/.test(l));
if (lines[0]) out.serial = lines[0];
}
}
return out;
}
if (brand === 'huawei' || allowBareFallback) {
out.brand = brand || 'huawei';
out.model = 'ROUTER K562E-10 50087708 HUAWEI';
const hwHexMatch = text.match(/\b((?:48575443|HWTC)[0-9A-Z]{8,14})\b/);
if (hwHexMatch) {
out.serial = hwHexMatch[1].replace(/O/g, '0');
} else {
const snMatch = text.match(/(?:^|[\s\n])(?!D[\s._\/-]*SN)(?:S\/?N|SN)[:\s;#=-]*([0-9A-Z]{8,22})\b/);
if (snMatch) {
out.serial = snMatch[1];
} else if (allowBareFallback) {
const lines = text.split(/[\r\n]+/).map(l => l.replace(/\s+/g, '')).filter(l => /^[0-9A-Z]{8,22}$/.test(l));
if (lines[0]) out.serial = lines[0];
}
}
}
// Respaldo: serie de repetidor de 16 dígitos aunque la etiqueta S/N no se lea.
if (!out.serial) {
const digits = text.match(/(?<![0-9])([0-9]{16})(?![0-9])/);
if (digits) out.serial = digits[1];
}
return out;
}

function resolveTargetedExtraction(target, rawText, allowBareFallback = false) {
const kind = target.kind || 'main';
const selVal = target.modelSelectEl ? target.modelSelectEl.value : '';
const isPlantillaEmta = (typeof window.getCurrentTech === 'function' && window.getCurrentTech() === 'hfc');
if (kind === 'ticket') {
const ticketNum = extractTicketNumber(rawText, allowBareFallback);
return { kind: 'ticket', serial: ticketNum, ticket: ticketNum };
}
if (kind === 'emta_mta') {
const suite = extractEmtaSuite(rawText, allowBareFallback);
const val = suite.mtaMac || suite.cmMac || extractEmtaCmMac(rawText, true);
return { kind: 'emta_mta', serial: val, mtaMac: val, tech: 'hfc' };
}
if (kind === 'emta_wan') {
const suite = extractEmtaSuite(rawText, allowBareFallback);
const val = suite.wanMac || suite.cmMac || extractEmtaCmMac(rawText, true);
return { kind: 'emta_wan', serial: val, wanMac: val, tech: 'hfc' };
}
if (kind === 'deco') {
return { kind: 'deco', ...extractDecoData(rawText, selVal, isPlantillaEmta, allowBareFallback) };
}
if (kind === 'repetidor') {
return { kind: 'repetidor', ...extractRepeaterData(rawText, selVal, allowBareFallback) };
}
if (kind === 'ont') {
return { kind: 'ont', ...extractOntData(rawText, allowBareFallback) };
}
let resolvedSubkind = '';
if (kind === 'main' && typeof window.getCurrentTech === 'function') {
const currentTech = window.getCurrentTech();
if (currentTech === 'hfc') resolvedSubkind = 'emta';
else if (currentTech === 'ftth') resolvedSubkind = 'ont';
}
if (!resolvedSubkind) {
const upper = String(rawText || '').toUpperCase();
const suiteProbe = extractEmtaSuite(rawText, false);
const hasKnownHfcOui = !!(suiteProbe.cmMac && typeof window.resolverModeloHfcPorMac === 'function' && window.resolverModeloHfcPorMac(suiteProbe.cmMac));
const looksEmta = hasKnownHfcOui || /(?:CM[\s._-]*MAC|CMAC|E?MTA[\s._-]*MAC|HFC[\s._-]*MAC|CABLE\s*MODEM|DOCSIS|CGA2121|CGA4233|F@ST3|FAST3|TG2482|TG3442|TG862|TG1662|TG1672|DPC39|DPQ39|TC7300|INFINITY601)/i.test(upper);
const looksOnt = /(?:GPON|PON\s*SN|48575443|5A544547|HWTC|ZTEG|HG8145|HG8245|F6600|F680|FAST5670|F@ST5670)/i.test(upper);
const looksDeco = /\b(?:B866V2(?:-H)?|SEI800[A-Z0-9]*|ZTEATV[0-9A-Z]+|GZ2[0-9A-Z]{6,}|DCX\d+|DCT\d+|HOST\s*S\/?N)\b/i.test(upper);
const looksRepeater = /\b(?:D[\s._\/-]*SN|H3601P|ZXHN\s*H3601P|K562E(?:-10)?|50087708|180000528400)\b/i.test(upper);
if (kind === 'auto' && looksDeco && !looksOnt && !looksEmta) {
return { kind: 'deco', ...extractDecoData(rawText, selVal, isPlantillaEmta, allowBareFallback) };
}
if (kind === 'auto' && looksRepeater && !looksEmta) {
return { kind: 'repetidor', ...extractRepeaterData(rawText, selVal, allowBareFallback) };
}
if (looksEmta && !looksOnt) resolvedSubkind = 'emta';
else if (looksOnt && !looksEmta) resolvedSubkind = 'ont';
else if (kind === 'auto') {
if (suiteProbe.cmMac) resolvedSubkind = 'emta';
else resolvedSubkind = 'ont';
}
}
if (resolvedSubkind === 'emta') {
const suite = extractEmtaSuite(rawText, allowBareFallback);
return {
kind: 'emta',
serial: suite.cmMac,
cmMac: suite.cmMac,
mtaMac: suite.mtaMac,
wanMac: suite.wanMac,
model: suite.model,
tech: 'hfc'
};
}
if (resolvedSubkind === 'ont') {
const ont = extractOntData(rawText, allowBareFallback);
return { kind: 'ont', serial: ont.serial, model: ont.model, brand: ont.brand, tech: 'ftth' };
}
const ontTry = extractOntData(rawText, false);
if (ontTry.serial) return { kind: 'ont', ...ontTry, tech: 'ftth' };
const suiteTry = extractEmtaSuite(rawText, allowBareFallback);
if (suiteTry.cmMac) {
return {
kind: 'emta',
serial: suiteTry.cmMac,
cmMac: suiteTry.cmMac,
mtaMac: suiteTry.mtaMac,
wanMac: suiteTry.wanMac,
model: suiteTry.model,
tech: 'hfc'
};
}
return { kind: 'unknown', serial: '', model: '' };
}

// ---- Nube OCR.Space (plantillas-extension, sin cambios de lógica) ----
// En Plantillas el motor local falla en la extensión (su Tesseract intenta cargar el worker desde un CDN que la CSP
// bloquea) y recognizeCanvasText cae siempre a esta ruta: el texto que ven sus extractores sale de OCR.Space.
// La clave integrada llega desde el puente de la extensión; las fotos se procesan en OCR.Space.
async function queryOCRSpaceAPI(dataUrl, apiKey, engine = '1') {
const formData = new FormData();
formData.append('base64Image', dataUrl);
formData.append('language', 'eng');
formData.append('isOverlayRequired', 'false');
formData.append('OCREngine', engine);
formData.append('scale', 'true');
formData.append('apikey', apiKey);
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), 14000);
try {
const response = await fetch('https://api.ocr.space/parse/image', {
method: 'POST',
body: formData,
headers: { 'apikey': apiKey },
signal: controller.signal
});
clearTimeout(timeoutId);
if (!response.ok) {
if (response.status === 503) {
throw new Error('503: Servidor de OCR.Space temporalmente saturado.');
}
throw new Error(`HTTP ${response.status}`);
}
const json = await response.json();
if (json.IsErroredOnProcessing) {
const errMsg = (json.ErrorMessage && json.ErrorMessage.length > 0) ? json.ErrorMessage[0] : '';
throw new Error(errMsg || 'Error en procesamiento de OCR.Space');
}
return (json.ParsedResults && json.ParsedResults.length > 0) ? (json.ParsedResults[0].ParsedText || '') : '';
} catch (err) {
clearTimeout(timeoutId);
throw err;
}
}
async function processCloudOCRSimple(croppedCanvas, cloudKey) {
const maxDim = 1200;
let finalCanvas = croppedCanvas;
if (croppedCanvas.width > maxDim || croppedCanvas.height > maxDim) {
const scale = maxDim / Math.max(croppedCanvas.width, croppedCanvas.height);
const resized = document.createElement('canvas');
resized.width = Math.round(croppedCanvas.width * scale);
resized.height = Math.round(croppedCanvas.height * scale);
const ctx = resized.getContext('2d');
ctx.drawImage(croppedCanvas, 0, 0, resized.width, resized.height);
finalCanvas = resized;
}
const dataUrl = finalCanvas.toDataURL('image/jpeg', 0.85);
const keysToTry = cloudKey ? [cloudKey] : [];
let lastError = null;
for (const key of keysToTry) {
try {
return await queryOCRSpaceAPI(dataUrl, key, '1');
} catch (err) {
console.warn(`Intento de nube con clave ${key} falló:`, err.message);
lastError = err;
if (err.message.includes('503')) break;
}
}
throw lastError || new Error('No se pudo completar el escaneo en la nube.');
}
async function recognizeLocal(canvas, binarize) {
 const res = await (await getWorker()).recognize(preprocessCanvasForOCR(canvas, binarize));
 return (res && res.data && res.data.text) ? res.data.text : "";
}
async function recognizeCanvasText(canvas, cloudKey) {
 if (cloudKey) {
  try { return await processCloudOCRSimple(canvas, cloudKey); }
  catch (err) { /* sin red o clave inválida: se usa el motor local */ }
 }
 const res = await (await getWorker()).recognize(preprocessCanvasForOCR(canvas));
 return (res && res.data && res.data.text) ? res.data.text : '';
}

// ---- Adaptación a Lucario ----
// Tipo elegido en la interfaz → "target" de Plantillas. Tecnología: EMTA y deco HFC = hfc; ONT = ftth.
function targetFor(kind,type){
 const t=String(type||'').toUpperCase();
 if(t==='REPETIDOR')return {kind:'repetidor'};
 if(t.startsWith('DECO'))return {kind:'deco'};
 if(t==='ONT')return {kind:'ont'};
 if(t==='EMTA')return {kind:'main'};
 return {kind:'auto'};
}
function toLucario(x,rawText){
 if(!x||!x.serial)return null;
 const base={ok:true,rawText,tech:x.tech||''};
 if(x.kind==='emta')return {...base,kind:'MAC',value:String(x.cmMac).replace(/:/g,''),equipmentType:'EMTA',...(x.model?{model:x.model}:{})};
 if(x.kind==='ont')return {...base,kind:'Serie',value:x.serial,equipmentType:'ONT',...(x.model?{model:x.model}:{})};
 if(x.kind==='repetidor')return {...base,kind:'Serie',value:x.serial,equipmentType:'REPETIDOR',...(x.model?{model:x.model}:{})};
 if(x.kind==='deco'){
  const hfc=x.mode==='deco_emta';
  return {...base,kind:'Serie',value:x.serial,equipmentType:hfc?'DECO HFC':'DECO IPTV',tech:hfc?'hfc':'ftth',
   ...(x.model?{model:x.model}:{}),...(/^\d{7,18}$/.test(String(x.ua||'').replace(/-/g,''))?{ua:String(x.ua).replace(/-/g,'')}:{})};
 }
 return null;
}
// Regla exclusiva de Plume: lee SN (serie) y MAC del mismo texto.
function plumeFromText(raw){
 const up=String(raw||'').toUpperCase();
 let serial='';
 const sn=up.match(/S\s*\/?\s*N[:\s;#=-]*([0-9]{12,20})\b/);
 if(sn) serial=sn[1];
 else {const d=up.match(/(?<![0-9])([0-9]{16})(?![0-9])/); if(d) serial=d[1];}
 let mac='';
 const lab=up.match(/\bMAC\b[^0-9A-Z\r\n]{0,6}((?:[0-9OA-F][:.\- ]?){11}[0-9OA-F])\b/);
 if(lab) mac=lab[1].replace(/O/g,'0').replace(/[^0-9A-F]/g,'');
 if(mac.length!==12){ mac=''; for(const tok of up.split(/[^0-9A-Z]+/)){const c=tok.replace(/O/g,'0'); if(c.length===12&&/^[0-9A-F]{12}$/.test(c)&&/\d/.test(c)&&/[A-F]/.test(c)){mac=c;break;}} }
 return {serial,mac};
}
async function scanMessage({kind,mime,base64,equipmentType='',ocrSpaceKey='',plume=false}){
 if(busy)return {ok:false};
 busy=true;let bitmap=null;const t0=performance.now();let ocrMs=0;
 const done=r=>({...r,ocrMs:Math.round(ocrMs),totalMs:Math.round(performance.now()-t0)});
 try{
  if(!['Serie','MAC','UA','equipo'].includes(kind)||kind==='UA')return {ok:false};
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  bitmap=await createImageBitmap(new Blob([bytes],{type:mime}));
  await loadHfcOui();
  if(!workerPromise)getWorker().catch(()=>{});
  const source=document.createElement('canvas');source.width=bitmap.width;source.height=bitmap.height;
  source.getContext('2d').drawImage(bitmap,0,0);
  const t1=performance.now();
  const cloudKey=/^[A-Za-z0-9]{8,40}$/.test(String(ocrSpaceKey))?String(ocrSpaceKey):'';
  const t=String(equipmentType||'').toUpperCase();
  CURRENT_TECH=t==='EMTA'||t==='DECO HFC'?'hfc':t==='ONT'?'ftth':'';
  const target=targetFor(kind,t);
  // kind MAC sin tipo: se trata como EMTA (la C MAC solo existe en EMTA).
  if(kind==='MAC'&&target.kind==='auto'){target.kind='main';CURRENT_TECH='hfc';}
  // Varias pasadas locales (gris y binarizado): gana la que da el valor más largo.
  // Nube primero (si hay clave); si no da valor, cae a las pasadas locales.
  const passes=cloudKey?['cloud','gray','otsu']:['gray','otsu'];
  let best=null,bestRaw='',bestLen=-1,bestUa='';
  for(const pass of passes){
   let text='';
   try{text=pass==='cloud'?await processCloudOCRSimple(source,cloudKey):await recognizeLocal(source,pass==='otsu');}catch{text='';}
   text=(text||'').trim();
   if(plume){
    const p=plumeFromText(text);
    const score=(p.serial?p.serial.length:0)+(p.mac?12:0);
    if(score>bestLen||!best){best=p.serial?{ok:true,kind:'Serie',value:p.serial,equipmentType:'REPETIDOR',mac:p.mac,rawText:text}:{ok:false,rawText:text,mac:p.mac};bestRaw=text;bestLen=score;}
    if(pass==='cloud'&&p.serial&&p.mac)break;
    continue;
   }
   const res=toLucario(resolveTargetedExtraction(target,text,true),text);
   const hd=res?.equipmentType==='DECO HFC';
   const okSerial=hd&&/^M\d{5}[0-9A-Z]{6}$/.test(res.value);
   if(hd&&res.ua&&(!bestUa||res.ua.length===16))bestUa=res.ua;
   const len=res&&res.value?String(res.value).length+(okSerial?100:0):0;
   if(len>bestLen||(!best&&res)){best=res;bestRaw=text;bestLen=len;}
   // En deco HD se sigue con las pasadas locales hasta tener serie válida y UA.
   if(pass==='cloud'&&len>0&&(!hd||(okSerial&&bestUa)))break;
   if(hd&&okSerial&&bestUa)break;
  }
  ocrMs=performance.now()-t1;
  if(best?.equipmentType==='DECO HFC'&&bestUa)best={...best,ua:bestUa};
  return done(best||{ok:false,rawText:bestRaw});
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
