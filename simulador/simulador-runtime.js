(() => {
 'use strict';
 const subs=new Set();
 // Misma clave que sac-bridge.js: el simulador usa la nube primero, igual que la extensión.
 const SIM_OCR_KEY='\x4b\x38\x39\x34\x36\x36\x37\x35\x32\x38\x35\x30\x37\x39\x32\x38\x38\x39\x35\x37';
 const mockRows=[
  {date:'10/12/2026 08:15',action:'Alta ONT · simulada',status:'SUCCESS'},
  {date:'10/12/2026 08:22',action:'Validación · simulada',status:'FAILED'}
 ];
 // Esta página usa exclusivamente un perfil ficticio y almacenamiento local.
 try { localStorage.setItem('lucario_advisor_profile_v1',JSON.stringify({name:'ASESOR DEMO',code:'E000000'})); } catch {}
 let scanFrame=null, scanReady=null;
 function hiddenScanner(){
  if(scanReady)return scanReady;
  scanReady=new Promise((resolve,reject)=>{
   const frame=document.createElement('iframe');
   frame.hidden=true;frame.setAttribute('aria-hidden','true');frame.src='../ocr/engine.html';scanFrame=frame;
   const timeout=setTimeout(()=>reject(new Error('OCR local')),6000);
   frame.addEventListener('load',()=>{clearTimeout(timeout);resolve(frame);},{once:true});
   document.body.append(frame);
  }).catch(error=>{scanFrame?.remove();scanFrame=null;scanReady=null;throw error;});
  return scanReady;
 }
 async function scan(m){
  if(!['127.0.0.1','localhost','[::1]'].includes(location.hostname))return {ok:false};
  const frame=await hiddenScanner();
  return new Promise(resolve=>{
   const channel=new MessageChannel();
   const finish=result=>{clearTimeout(timer);channel.port1.close();resolve(result);};
   const timer=setTimeout(()=>finish({ok:false}),45000);
   channel.port1.onmessage=({data})=>finish(data);
   frame.contentWindow.postMessage({...m,ocrSpaceKey:SIM_OCR_KEY,action:'lucarioLocalOcrEngine'},location.origin,[channel.port2]);
  });
 }
 function request(m){
  if(m.action==='lcScanChatPhoto')return scan(m).catch(()=>({ok:false}));
  if(m.action==='lcSacLookup'){
   // Datos ficticios visibles en el simulador para cualquier serie ONT válida.
   // En la extensión instalada, la consulta real sigue yendo a la pestaña SAC.
   return Promise.resolve({ok:true,rows:/^[45][A-Z0-9]{15}$/.test(String(m.serial||''))?mockRows:[]});
  }
  return Promise.resolve({ok:false});
 }
 async function image(value){
  try {
   const u=new URL(value,location.href);
   if(u.origin!==location.origin || u.protocol==='file:')return {ok:false};
   const resp=await fetch(u,{credentials:'omit',cache:'no-store'});if(!resp.ok)return {ok:false};
   const blob=await resp.blob();if(!blob.type.startsWith('image/')||blob.size>4000000)return {ok:false};
   return await new Promise(resolve=>{const fr=new FileReader();fr.onerror=()=>resolve({ok:false});fr.onload=()=>resolve({ok:true,dataUrl:fr.result});fr.readAsDataURL(blob);});
  } catch {return {ok:false};}
 }
 window.lucarioSimRuntime={request,image,subscribe:fn=>subs.add(fn),unsubscribe:fn=>subs.delete(fn)};
})();
