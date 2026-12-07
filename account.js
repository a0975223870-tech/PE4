import {cloudConfig} from './cloud-config.js?v=20261207-engine1';
import {createCloudStore} from './cloud-store.js?v=20261207-engine1';
export async function createAccount({local,onChange,toast}) {
  const $=id=>document.getElementById(id);
  let client=null,user=null,store=null,scope='local',ready=false,recovery=false,previousOwner=null;
  const configured=!!(cloudConfig.url&&cloudConfig.publishableKey);
  const owner=()=>user?.id??null;
  const updateUI=()=>{
    $('account-button').textContent=user?'帳號設定':'登入／註冊';
    $('account-user').textContent=user?`登入帳號：${user.email}`:'Email 與密碼登入，讓個股研究在不同裝置接續。';
    $('account-signed-out').hidden=!!user&&!recovery;
    $('account-signed-in').hidden=!user||recovery;
    $('account-password-row').hidden=false;
    $('account-password').autocomplete=recovery?'new-password':'current-password';
    $('account-password').minLength=recovery?8:1;
    $('account-email-row').hidden=recovery;
    $('account-email').required=!recovery;
    $('account-submit').textContent=recovery?'更新密碼':'登入';
    $('account-register').hidden=recovery;$('account-reset').hidden=recovery;
    $('library-cloud-option').disabled=!user;
    $('library-scope').value=scope;
    $('copy-to-account').hidden=!user||scope!=='local';
    const cloud=scope==='cloud';
    document.querySelector('.local-badge').textContent=cloud?'儲存在登入帳號':'儲存在這台裝置';
    $('library-storage-notice').textContent=cloud?'這裡顯示目前登入帳號的個股，查詢與修改會儲存到此帳號。裝置原有存檔保留在「這台裝置」。':'資料保存在目前瀏覽器。登入後可切換帳號個股庫，或將目前個股複製到帳號；裝置存檔不會自動上傳或刪除。';
  };
  async function changed(){updateUI();if(ready)await onChange();}
  function applySession(session,event){
    const next=session?.user??null,changedOwner=(next?.id??null)!==previousOwner;
    user=next;
    if(changedOwner){previousOwner=owner();store=user?createCloudStore(client,user.id,owner):null;scope=user?'cloud':'local';}
    if(event==='PASSWORD_RECOVERY'){recovery=true;$('account-dialog').showModal();}
    if(ready&&(changedOwner||event==='PASSWORD_RECOVERY'))queueMicrotask(()=>changed().catch(e=>toast(e.message)));
    else updateUI();
  }
  if(configured){
    try{
      if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cloudConfig.url))throw Error('獨立雲端專案網址尚未設定完成。');
      const {createClient}=await import('./supabase-sdk.js?v=20261207-engine1');
      client=createClient(cloudConfig.url,cloudConfig.publishableKey,{auth:{storageKey:'pe-lab-account-session-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
      client.auth.onAuthStateChange((event,session)=>applySession(session,event));
      const {data,error}=await client.auth.getSession();if(error)throw error;applySession(data.session,'INITIAL_SESSION');
      $('account-availability').textContent='裝置存檔與帳號存檔分開保留，登入後預設使用帳號個股庫。';
    }catch(error){$('account-availability').textContent=`帳號連線未完成：${error.message}`;client=null;user=null;store=null;scope='local';}
  }else $('account-availability').textContent='帳號儲存尚未啟用。獨立雲端專案設定完成後即可註冊登入，目前可繼續使用裝置個股庫。';
  $('account-form').querySelectorAll('input,button').forEach(el=>{el.disabled=!client;});
  const status=$('account-status');
  async function action(mode){
    if(!client)return;
    const email=$('account-email').value.trim(),password=$('account-password').value;
    if(mode!=='reset'&&!recovery&&!$('account-form').reportValidity())return;
    if(mode==='reset'&&!$('account-email').reportValidity())return;
    if((mode==='signup'||recovery)&&password.length<8){status.textContent='新密碼請至少輸入 8 個字元。';return;}
    const buttons=[...$('account-form').querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);status.textContent='處理中…';
    const redirectTo=new URL('./',location.href).href;
    try{
      let response;
      if(recovery)response=await client.auth.updateUser({password});
      else if(mode==='signup')response=await client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}});
      else if(mode==='reset')response=await client.auth.resetPasswordForEmail(email,{redirectTo});
      else response=await client.auth.signInWithPassword({email,password});
      if(response.error)throw response.error;
      $('account-password').value='';
      if(recovery){recovery=false;updateUI();status.textContent='密碼已更新。';}
      else if(mode==='reset')status.textContent='若此 Email 可重設密碼，會收到重設信，請依信中連結操作。';
      else if(mode==='signup'&&!response.data.session)status.textContent='請至信箱確認 Email，完成後再登入。';
      else{status.textContent='已登入';$('account-dialog').close();toast('已登入，已切換到帳號個股庫。');}
    }catch(error){status.textContent=error.message==='Invalid login credentials'?'Email 或密碼不正確，或 Email 尚未確認。':`帳號操作未完成：${error.message}`;}
    finally{buttons.forEach(b=>b.disabled=false);}
  }
  $('account-button').onclick=()=>{$('account-password').value='';status.textContent='';$('account-dialog').showModal();};
  $('account-dialog').addEventListener('close',()=>{$('account-password').value='';});
  $('account-form').onsubmit=event=>{event.preventDefault();action('signin');};
  $('account-register').onclick=()=>action('signup');$('account-reset').onclick=()=>action('reset');
  $('account-logout').onclick=async()=>{
    if(!client)return;
    const {error}=await client.auth.signOut({scope:'local'});
    if(error){status.textContent=`登出未完成：${error.message}`;return;}
    recovery=false;applySession(null,'SIGNED_OUT');$('account-dialog').close();toast('已登出，裝置存檔仍保留。');
  };
  $('library-scope').onchange=async()=>{scope=$('library-scope').value==='cloud'&&user?'cloud':'local';await changed();};
  updateUI();ready=true;
  return {getStore:()=>scope==='cloud'&&store?store:local,getCloudStore:()=>store,getScope:()=>scope,isSignedIn:()=>!!user,async getSearchHeaders(){
    if(!client)return{};const {data}=await client.auth.getSession();return data.session?.access_token?{Authorization:`Bearer ${data.session.access_token}`} : {};
  }};
}
