export const DEFAULT_KD = Object.freeze({lookback:9,kPeriod:9,dPeriod:9});
export function kdSettings(input={}) {
  return Object.fromEntries(Object.entries(DEFAULT_KD).map(([key,fallback])=>{
    const n=Number(input[key]??fallback);
    if(!Number.isInteger(n)||n<1||n>104)throw new Error('KD 參數請填入 1–104 的整數週數。');
    return [key,n];
  }));
}
export function mondayOf(date) {
  const d=new Date(`${date}T00:00:00Z`);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
}
export function weeklyKD(weeks,input={}) {
  const settings=kdSettings(input);let k=50,d=50;
  return weeks.map((week,i)=>{
    if(i+1<settings.lookback)return {...week,rsv:null,k:null,d:null};
    const window=weeks.slice(i-settings.lookback+1,i+1),high=Math.max(...window.map(w=>w.high)),low=Math.min(...window.map(w=>w.low));
    const rsv=high===low?50:(week.close-low)/(high-low)*100;
    k+=(rsv-k)/settings.kPeriod;d+=(k-d)/settings.dPeriod;
    return {...week,rsv,k,d};
  });
}
export function weeklyData(snapshot,result,input={}) {
  const todayParts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const part=type=>todayParts.find(p=>p.type===type).value;
  const currentYear=Number(part('year')),end=part('year')+'-'+part('month')+'-'+part('day');
  const settings=kdSettings(input),start=`${snapshot.endYear-4}-01-01`;
  // Include accepted daily prices through the latest available trading day.
  // The original five complete historical years and their PE statistics stay unchanged.
  const prices=result.prices.filter(p=>p.date>=start&&p.date<=end).slice().sort((a,b)=>a.date.localeCompare(b.date));
  const groups=new Map(),dateIndex=new Map();
  for(const p of prices){
    const monday=mondayOf(p.date);let week=groups.get(monday);
    if(!week){week={weekStart:monday,firstDate:p.date,lastDate:p.date,open:p.open,close:p.close,high:p.max,low:p.min,days:0};groups.set(monday,week);}
    week.lastDate=p.date;week.close=p.close;week.high=Math.max(week.high,p.max);week.low=Math.min(week.low,p.min);week.days++;
    dateIndex.set(p.date,groups.size-1);
  }
  const weeks=weeklyKD([...groups.values()],settings);
  const years=result.rows.map(row=>{
    const daily=prices.filter(p=>Number(p.date.slice(0,4))===row.year);
    if(!daily.length)return {year:row.year,roc:row.roc,high:null,low:null,complete:row.completePrice};
    const high=Math.max(...daily.map(p=>p.max)),low=Math.min(...daily.map(p=>p.min));
    if(high!==row.hi||low!==row.lo)throw new Error(`${row.roc} 年週線高低點與五年統計不一致，請重新檢核。`);
    const highDate=daily.find(p=>p.max===high).date,lowDate=daily.find(p=>p.min===low).date;
    return {year:row.year,roc:row.roc,high,low,highDate,lowDate,highIndex:dateIndex.get(highDate),lowIndex:dateIndex.get(lowDate),complete:row.completePrice};
  });
  for(let year=snapshot.endYear+1;year<=currentYear;year++){
    const daily=prices.filter(p=>Number(p.date.slice(0,4))===year),current=year===currentYear;
    const lastDate=daily.at(-1)?.date||'';
    if(!daily.length){years.push({year,roc:year-1911,high:null,low:null,complete:false,current,lastDate});continue;}
    const high=Math.max(...daily.map(p=>p.max)),low=Math.min(...daily.map(p=>p.min));
    const highDate=daily.find(p=>p.max===high).date,lowDate=daily.find(p=>p.min===low).date;
    years.push({year,roc:year-1911,high,low,highDate,lowDate,highIndex:dateIndex.get(highDate),lowIndex:dateIndex.get(lowDate),complete:!current&&new Set(daily.map(p=>p.date.slice(5,7))).size===12,current,lastDate});
  }
  return {weeks,years,settings,start,end,currentYear,firstDate:prices[0]?.date||'',lastDate:prices.at(-1)?.date||'',days:prices.length};
}
