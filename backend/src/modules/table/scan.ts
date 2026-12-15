// The QR fragment stays in the browser. Only the explicit confirmation starts a session.
export const scanPage = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Table check-in</title>
<style>
body{display:grid;place-items:center;min-height:100svh;margin:0;background:#f6f2e8;color:#182e28;font:17px/1.5 system-ui}
main{width:min(82vw,24rem);padding:2rem 0}small{font-weight:700;letter-spacing:.16em;color:#80502b}
h1{font:normal 2.6rem Georgia;overflow-wrap:anywhere;margin:1rem 0}
p{overflow-wrap:anywhere}button{padding:1rem 2rem;background:#174d40;border:0;color:white;border-radius:.7rem;font:inherit;width:100%;cursor:pointer}
button:disabled{opacity:.6}
</style></head><body>
<main><small>TABLE CHECK-IN</small><h1 id="title">Checking your table…</h1>
<p role="status" id="message"></p><button hidden>Start dining</button></main>
<script>
const code=location.hash.slice(1);
const button=document.querySelector('button'), title=document.querySelector('h1'), message=document.querySelector('p');
const key='dining:'+code;
async function call(route,token){
 const response=await fetch('/api/v1/dining/'+route,token?
 {headers:{Authorization:'Bearer '+token}}:
 {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
 if(!response.ok)throw response.status;
 return response.json();
}
function showSession(data){
 title.textContent=data.restaurantName;
 message.textContent=data.tableName+' · Checked in until '+new Date(data.expiresAt).toLocaleTimeString();
 button.hidden=true;
}
function error(status){
 title.textContent='Check-in unavailable';
 message.textContent=status===409?'This table is occupied. Please ask a waiter.':
 status===404||status===400?'This QR code is unavailable. Please ask a waiter.':'Please reload and try again.';
 button.hidden=true;
}
async function load(){
 if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw 400;
 const token=sessionStorage.getItem(key);
 if(token){
 try{return showSession(await call('session',token))}catch(status){if(status!==401)throw status;sessionStorage.removeItem(key)}
 }
 const info=await call('preview');
 title.textContent=info.restaurantName;
 message.textContent=info.tableName+(info.available?' · Confirm your table to begin.':' · Already occupied. Please ask a waiter.');
 button.hidden=!info.available;
}
button.onclick=async()=>{
 button.disabled=true;
 try{
 const data=await call('sessions');
 sessionStorage.setItem(key,data.token);
 showSession(data);
 }catch(status){error(status)}
};
load().catch(error);
</script></body></html>`;
