'use strict';
// Isolated, on-demand, read-only integrations. No data persisted from SAC/OCR.
const LC_SAC_ORIGINS = new Set(['https://incognito.claro.com.pe','http://incognito.claro.com.pe','https://172.17.51.6','http://172.17.51.6']);
const lcWeb = (u) => {try{return new URL(u);}catch{return null;}};
const lcLaraigo = sender => {
 const u=lcWeb(sender.tab?.url);
 return sender.frameId===0 && u && u.protocol==='https:' && /(^|\.)laraigo\.com$/i.test(u.hostname);
};
const lcSacPage = u => {const v=lcWeb(u);return v && LC_SAC_ORIGINS.has(v.origin) && /^\/sac(?:\/|$)/i.test(v.pathname);};
const lcOnt = s => /^(?:[A-Z][A-Z0-9]{9,19}|(?:48575443|5A544547)[A-F0-9]{6,12}|53[A-F0-9]{13,14})$/.test(s)&&!/^[A-F0-9]{12}$/.test(s);
let lucarioOcrOpening = null;
const LUCARIO_OCR_PAGE = 'ocr/engine.html';
// Clave integrada para el OCR de esta extensión. Las imágenes escaneadas se envían a OCR.Space.
const LUCARIO_OCR_SPACE_KEY = '\x4b\x38\x39\x34\x36\x36\x37\x35\x32\x38\x35\x30\x37\x39\x32\x38\x38\x39\x35\x37';
async function lucarioEnsureOcrDocument() {
 const url=chrome.runtime.getURL(LUCARIO_OCR_PAGE);
 if(!lucarioOcrOpening) {
  lucarioOcrOpening=(async()=>{
   const contexts=typeof chrome.runtime.getContexts==='function'
    ?await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]})
    :(await clients.matchAll()).filter(client=>client.url===url);
   if(!contexts.length)await chrome.offscreen.createDocument({
    url:LUCARIO_OCR_PAGE,reasons:['WORKERS'],justification:'Reconocer localmente una foto del ticket sin abrir una pestaña.'
   });
  })().finally(()=>{lucarioOcrOpening=null;});
 }
 await lucarioOcrOpening;
}
async function lcRunAction(req,sender){
 if(req.action==='lcWarmOcrEngine'){
  if(!lcLaraigo(sender))return {ok:false};
  await lucarioEnsureOcrDocument();
  return (await chrome.runtime.sendMessage({action:'lucarioWarmOcrEngine'}))||{ok:false};
 }
 if(req.action==='lcSacLookup'){
  const serial=String(req.serial||'').toUpperCase();
  if(!lcLaraigo(sender)||!lcOnt(serial))return {ok:false,status:'invalid'};
  const tabs=(await chrome.tabs.query({})).filter(t=>lcSacPage(t.url)&&t.incognito===sender.tab.incognito);
   const tab=tabs.find(t=>{try{return new URL(t.url).searchParams.get('criteria')?.toUpperCase()===serial&&!/\/login/i.test(t.url);}catch{return false;}})
    ||tabs.find(t=>t.active&&!/\/login/i.test(t.url))||tabs.find(t=>!/\/login/i.test(t.url))||tabs[0];
  if(!tab)return {ok:false,status:'no_tab'};
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[serial,[...LC_SAC_ORIGINS]],func:async (serial,allowed)=>{
   if(!allowed.includes(location.origin)||!/^\/sac(?:\/|$)/i.test(location.pathname))return {ok:false,status:'no_tab'};
     const sacCss=async doc=>{
      let out='';
      for(const l of [...doc.querySelectorAll('link[rel~=stylesheet]')].slice(0,10)){
       const href=l.getAttribute('href');if(!href)continue;
       let u;try{u=new URL(href,location.origin);}catch{continue;}
       if(u.origin!==location.origin)continue;
       const r=await fetch(u,{credentials:'same-origin',cache:'force-cache'}).catch(()=>null);
       if(r?.ok)out+=(await r.text()).slice(0,400000)+'\n';
      }
      return out.slice(0,1500000);
     };
     const parseHistory=doc=>{
      const simplify=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      const val=el=>{let copy=el.cloneNode(true);copy.querySelectorAll('script,style,template,[hidden]').forEach(n=>n.remove());return copy.textContent.trim().replace(/\s+/g,' ').slice(0,140);};
      for(const t of doc.querySelectorAll('table')){
       const head=t.tHead?.rows[0]||[...t.rows].find(row=>row.querySelector('th'));if(!head)continue;
       const names=[...head.cells].map(val).map(simplify);
       const ai=names.findIndex(x=>/^(accion|action)/.test(x)),si=names.findIndex(x=>/^(estado|status)/.test(x)),di=names.findIndex(x=>/fecha|hora|time|date|modifica|modified/.test(x));
       if(ai<0||si<0)continue;
       const headers=[...head.cells].map(val);
       const rows=[...t.rows].filter(row=>row!==head&&row.cells.length>Math.max(ai,si)&&!row.querySelector('th')).slice(0,25).map(row=>({cells:[...row.cells].map(val),actionIndex:ai,action:val(row.cells[ai]),status:val(row.cells[si]),date:di<0?'':val(row.cells[di])})).filter(r=>r.action||r.status);
       const clone=t.cloneNode(true);
       clone.querySelectorAll('script,style,link,template,noscript').forEach(n=>n.remove());
       clone.querySelectorAll('*').forEach(el=>{
        [...el.attributes].forEach(a=>{if(/^on/i.test(a.name)||/^javascript:/i.test(a.value.trim()))el.removeAttribute(a.name);});
        for(const a of ['src','href'])if(el.hasAttribute(a))try{el.setAttribute(a,new URL(el.getAttribute(a),location.origin).href);}catch{}
       });
       return {headers,rows,html:clone.outerHTML.slice(0,400000)};
      }
      if(/no (?:se encontraron|hay) (?:registros|resultados)|no records found|0 registros/.test(simplify(doc.body?.textContent)))return {rows:[]};
      return null;
     };
     const criteriaInput=[...document.querySelectorAll('input')].find(input=>/^(?:criteria|searchcriteria)$/i.test(input.name||input.id||'')
       ||input.value.trim().toUpperCase()===serial);
     const currentCriteria=criteriaInput?.value.trim().toUpperCase()
      ||new URLSearchParams(location.search).get('criteria')?.trim().toUpperCase();
     if(currentCriteria===serial){
      const current=parseHistory(document);
      if(current?.rows.length)return {ok:true,rows:current.rows,html:current.html,css:await sacCss(document)};
     }
   const u=new URL('/sac/HistorySearch.action',location.origin);
   u.search=new URLSearchParams({searchSubmit:'true',advancedSearch:'false',lastSearchWasAdvanced:'',criteria:serial,pageSize:'25',offset:'1'});
   for(const key of ['accountNumber','deviceIdentifier','serviceIdentifier','action','actionDetails','description','username','errorCode','status','startTime','endTime'])u.searchParams.set('refinedSearchCriteria.'+key,'');
   u.searchParams.set('refinedSearchCriteria.refinedSearch','false');
   const res=await fetch(u,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)}).catch(()=>null);
   if(!res)return {ok:false,status:'no_response'};
   if([401,403].includes(res.status))return {ok:false,status:'auth'};
   if(!res.ok)return {ok:false,status:'http'};
   const markup=await res.text();
   if(markup.length>2000000)return {ok:false,status:'unexpected'};
   const doc=new DOMParser().parseFromString(markup,'text/html');
   if(/\/login/i.test(res.url)||doc.querySelector('input[type=password]'))return {ok:false,status:'auth'};
     const parsed=parseHistory(doc);
     return parsed?{ok:true,rows:parsed.rows,html:parsed.html,css:await sacCss(doc)}:{ok:false,status:'unexpected'};
  }});
  return result?.result||{ok:false,status:'no_response'};
 }
 if(req.action==='lcScanChatPhoto'){
  if(!lcLaraigo(sender)||!['Serie','MAC','UA','equipo'].includes(req.kind)||
     !['image/jpeg','image/png','image/webp','image/gif','image/bmp','image/avif','application/octet-stream'].includes(req.mime)||
     typeof req.base64!=='string'||!req.base64.length||req.base64.length>16*1024*1024||req.base64.length%4!==0||
     !chrome.offscreen?.createDocument)return {ok:false};
  await lucarioEnsureOcrDocument();
  return (await chrome.runtime.sendMessage({
   ocrSpaceKey:LUCARIO_OCR_SPACE_KEY,
   action:'lucarioLocalOcrEngine',mime:req.mime,base64:req.base64,kind:req.kind,
   equipmentType:/^[A-Z0-9 ]{0,24}$/.test(String(req.equipmentType||''))?String(req.equipmentType||''):'',
   plume:req.plume===true
  }))||{ok:false};
 }
 if(req.action==='lcReadOcrPhoto'){
  if(!lcLaraigo(sender)||typeof req.url!=='string'||req.url.length>4096)return {ok:false};
  const url=lcWeb(req.url), origin=lcWeb(sender.tab.url).origin;
  if(!url||url.protocol!=='https:'||url.username||url.password)return {ok:false};
  const limit=12*1024*1024;
  const response=await fetch(url,{credentials:url.origin===origin?'include':'omit',redirect:'error',
    referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(10000)});
  const mime=String(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
  if(!response.ok||!response.body||!['image/jpeg','image/png','image/webp','image/gif','image/bmp','image/avif','application/octet-stream'].includes(mime)
     ||Number(response.headers.get('Content-Length'))>limit)return {ok:false};
  const reader=response.body.getReader(),chunks=[];
  let total=0;
  try{
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>limit){await reader.cancel();return {ok:false};}
    chunks.push(value);
   }
  }finally{reader.releaseLock();}
  if(!total)return {ok:false};
  const binary=[];
  for(const chunk of chunks)for(let n=0;n<chunk.length;n+=8192)binary.push(String.fromCharCode(...chunk.subarray(n,n+8192)));
  return {ok:true,mime,base64:btoa(binary.join(''))};
 }
 return {ok:false,status:'invalid'};
}
chrome.runtime.onMessage.addListener((req,sender,respond)=>{
 if(!['lcSacLookup','lcReadOcrPhoto','lcScanChatPhoto','lcWarmOcrEngine'].includes(req?.action))return false;
 if(sender.id!==chrome.runtime.id)return false;
 lcRunAction(req,sender).then(respond).catch(()=>respond({ok:false,status:'no_response'}));
 return true;
});
