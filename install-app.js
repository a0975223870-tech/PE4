// Install the existing HTTPS app, with no new data store or service-worker cache.
(() => {
 const button=document.getElementById('install-pe-lab'),dialog=document.getElementById('install-dialog');
 if(!button||!dialog)return;
 let deferred=null;
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const update=()=>{button.hidden=standalone();};
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferred=event;update();});
 window.addEventListener('appinstalled',()=>{deferred=null;button.hidden=true;if(dialog.open)dialog.close();});
 matchMedia('(display-mode: standalone)').addEventListener?.('change',update);
 button.addEventListener('click',async()=>{
  if(standalone())return;
  if(deferred){
   const prompt=deferred;deferred=null;
   try{await prompt.prompt();const choice=await prompt.userChoice;if(choice?.outcome==='accepted'){button.hidden=true;return;}if(choice?.outcome==='dismissed')return;}
   catch{/* Fall through to the native browser menu instructions. */}
  }
  if(!dialog.open)dialog.showModal();
 });
 dialog.querySelector('[data-close-install]').addEventListener('click',()=>dialog.close());
 update();
})();
