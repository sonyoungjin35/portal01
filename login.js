window.__portalAuthenticated=true;
window.PortalUserId='local-preview';
window.PortalStorage={getItem:k=>localStorage.getItem('preview:'+k),setItem:(k,v)=>localStorage.setItem('preview:'+k,v)};
document.querySelector('#auth-loading').hidden=true;
document.querySelector('#workspace-shell').hidden=false;
const n=document.querySelector('#account-name');if(n)n.textContent='미리보기 모드 (로그인·서버 없음)';
const l=document.querySelector('#logout');if(l)l.hidden=true;
import('./app.js');
