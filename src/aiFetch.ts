let code='';
let cloudEnabled=false;
export function enableCloudAI(value:boolean){
  cloudEnabled=value;
  if(!value){code='';unlock=undefined}
}
let paidSession=false;
export function setPaidSession(active:boolean){paidSession=active}
let unlock:Promise<string>|undefined;
function askCode(){
  return new Promise<string>(resolve=>{
    const dialog=document.createElement('dialog');
    dialog.style.cssText='margin:auto;padding:24px;color:white;background:#151635;border-radius:20px;max-width:92vw';
    dialog.innerHTML='<form method="dialog"><label>PicFinder · Åtkomstkod för AI<br><input style="margin:16px 0;padding:8px;border:1px solid #9795ee;border-radius:8px" type="password" autocomplete="off" maxlength="256"></label><br><button value="ok">Anslut</button><button style="margin-left:24px" value="cancel">Avbryt</button></form>';
    document.body.append(dialog);
    dialog.onclose=()=>{
      resolve(dialog.returnValue==='ok'?dialog.querySelector('input')!.value.trim():'');
      dialog.remove();
    };
    dialog.showModal();
  });
}

let health:Promise<{hasApiKey:boolean,requiresAccess:boolean}>|undefined;
export async function aiFetch(path:string,options:RequestInit){
  if(!cloudEnabled)return Response.json({code:'LOCAL_MODE',message:'Lokal AI är aktiv. OpenAI är avstängt.'},{status:403});
  const info=await (health??=fetch('/v1/health').then(r=>r.json()).catch(()=>{health=undefined;return {hasApiKey:false,requiresAccess:false}}));
  if(!info.hasApiKey) return Response.json({message:'OpenAI saknas på servern'},{status:503});
  const headers=new Headers(options.headers);
  if(info.requiresAccess && !paidSession){
    code=code || await (unlock??=askCode());
    if(!code){unlock=undefined;return Response.json({message:'AI avbruten.'},{status:401})}
    headers.set('Authorization','Bearer '+code);
  }
  if(!cloudEnabled)return Response.json({code:'LOCAL_MODE'},{status:403});
  const res=await fetch(path,{...options,headers});
  if(res.status===401){code='';unlock=undefined;paidSession=false;window.dispatchEvent(new Event('pf-access'))}
  if(res.status===402) window.dispatchEvent(new Event('pf-denied'));
  else if(path.includes('search/semantic') || path.includes('ask-library') || (path==='/v1/embed' && String(options.body).includes('RETRIEVAL_QUERY'))) window.dispatchEvent(new Event('pf-access'));
  return res;
}
