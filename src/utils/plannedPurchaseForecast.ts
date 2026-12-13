import type { ListItem } from '@/src/state/lists';
import { installmentAmountAt, monthDistance } from './installmentAmounts';

export function monthKey(date: Date, offset = 0) {
  const d=new Date(date.getFullYear(),date.getMonth()+offset,1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
const isForecastPlanKind = (kind: ListItem['kind']) => kind === 'purchase' || kind === 'trip' || kind === 'todo';

export function purchaseImpactAt(item: ListItem, month: string, firstMonth?: string) {
  const plan=item.purchasePlan;
  if(!isForecastPlanKind(item.kind)||item.done||item.price===null||!plan?.enabled)return 0;
  const start=firstMonth && plan.month<firstMonth ? firstMonth : plan.month;
  const offset=monthDistance(start,month);
  if(plan.mode==='cash')return offset===0?item.price:0;
  return installmentAmountAt(item.price,plan.months,offset);
}
export function wishlistForecastPurchases(items: ListItem[], firstMonth: string) {
  return items.flatMap(item=>{
    const plan=item.purchasePlan;
    if(!isForecastPlanKind(item.kind)||item.done||!plan?.enabled||item.price===null||item.price<=0)return [];
    const start=plan.month<firstMonth?firstMonth:plan.month;
    const [year,month]=start.split('-').map(Number);
    return Array.from({length:plan.mode==='cash'?1:plan.months},(_,index)=>{
      const key=monthKey(new Date(year,month-1,1),index);
      return {id:`${item.kind==='trip'?'trip':'wishlist'}:${item.id}:${index}`,name:plan.mode==='cash'?item.name:`${item.name} · payment ${index+1}/${plan.months}`,month:key,amount:purchaseImpactAt(item,key,firstMonth)};
    });
  });
}
