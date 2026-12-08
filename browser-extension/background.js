const IMPORT='https://a0975223870-tech.github.io/PE4/selected-eps-import.html';
const PATTERNS=['https://www.google.com/search*','https://www.google.com.tw/search*','https://google.com/search*','https://google.com.tw/search*','https://tw.stock.yahoo.com/*','https://tw.news.yahoo.com/*','https://tw.search.yahoo.com/search*','https://search.yahoo.com/search*','https://finance.yahoo.com/*'];
chrome.runtime.onInstalled.addListener(()=>{
 chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({id:'pe-lab-eps',title:'將選取文字匯入 PE Lab EPS',contexts:['selection'],documentUrlPatterns:PATTERNS}));
});
chrome.contextMenus.onClicked.addListener((info,tab)=>{
 if(info.menuItemId!=='pe-lab-eps'||!info.selectionText||!info.pageUrl)return;
 let u;try{u=new URL(info.pageUrl);}catch{return;}
 if(u.protocol!=='https:'||u.username||u.password||u.port)return;
 const google=['www.google.com','www.google.com.tw','google.com','google.com.tw'].includes(u.hostname);
 const yahooSearch=['tw.search.yahoo.com','search.yahoo.com'].includes(u.hostname);
 const yahoo=['tw.stock.yahoo.com','tw.news.yahoo.com','finance.yahoo.com'].includes(u.hostname);
 if(!(google&&u.pathname==='/search'||yahooSearch&&u.pathname==='/search'||yahoo))return;
 if(google||yahooSearch){const key=google?'q':'p',q=u.searchParams.get(key);if(!q)return;u.search='';u.searchParams.set(key,q.slice(0,200));}else u.search='';
 u.hash='';
 const payload={text:String(info.selectionText).slice(0,4000),url:u.href,title:String(tab?.title||u.hostname).slice(0,120)};
 chrome.tabs.create({url:IMPORT+'#selected='+encodeURIComponent(JSON.stringify(payload))});
});
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:IMPORT}));
