import { describe, expect, it } from 'vitest';
import type { TimelineRule } from '@/src/types/finance';
import { applyTimelineRules, expenseRulesOverlap, isTimelineRules } from '@/src/utils/timelineRules';
import { projectTimeline } from '@/src/utils/financeTimeline';
import { DEFAULT_FINANCE_STATE, DEFAULT_COMMUTE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
const raise: TimelineRule = { id:'r',name:'Raise',enabled:true,kind:'raise',unit:'percent',value:10,startMonth:'2026-12',repeat:'ongoing' };
const bonus: TimelineRule = { id:'b',name:'Bonus',enabled:true,kind:'bonus',unit:'salary',value:1,startMonth:'2026-12',repeat:'annual' };
describe('timeline forecast rules', () => {
  it('detects only actual shared expense months across ranges and yearly repeats', () => {
    const annual: TimelineRule={...raise,id:'e1',kind:'expenses',unit:'amount',repeat:'annual',startMonth:'2026-12',endMonth:'2028-12'};
    const other: TimelineRule={...annual,id:'e2',repeat:'ongoing',startMonth:'2027-01',endMonth:'2027-11'};
    expect(expenseRulesOverlap(annual,other)).toBe(false);
    expect(expenseRulesOverlap(annual,{...other,endMonth:'2027-12'})).toBe(true);
    expect(expenseRulesOverlap(annual,{...other,repeat:'once',startMonth:'2027-12',endMonth:undefined})).toBe(true);
    expect(expenseRulesOverlap(annual,{...other,repeat:'annual',startMonth:'2027-11',endMonth:undefined})).toBe(false);
    expect(expenseRulesOverlap(annual,{...other,enabled:false,endMonth:'2027-12'})).toBe(false);
    expect(expenseRulesOverlap(annual,annual)).toBe(false);
    expect(expenseRulesOverlap(annual,{...other,startMonth:'2029-12',endMonth:undefined})).toBe(false);
  });
  it('adds raises without compounding monthly and bases annual bonus on adjusted salary', () => {
    expect(applyTimelineRules([raise,bonus], '2026-11', 4000, 1000).income).toBe(4000);
    expect(applyTimelineRules([raise,bonus], '2026-12', 4000, 1000).income).toBe(8800);
    expect(applyTimelineRules([raise,bonus], '2027-01', 4000, 1000).income).toBe(4400);
    expect(applyTimelineRules([raise,bonus], '2027-12', 4000, 1000).income).toBe(8800);
  });
  it('bounds expenses by month range, keeps subscriptions and applies latest matching rule', () => {
    const expense: TimelineRule = { ...raise,id:'e',name:'Holiday costs',kind:'expenses',unit:'amount',value:2000,endMonth:'2027-01' };
    const rows = projectTimeline({ opening:0,income:4000,annualRate:0,expenses:1100,baseExpenses:1000,purchases:[],commitments:()=>0,today:new Date(2026,10,1),months:3,rules:[expense] });
    expect(rows.map(row=>row.expenses)).toEqual([2100,2100,1100]);
    expect(rows[2].closing).toBe(6700);
    expect(applyTimelineRules([expense,{...expense,id:'e2',value:1500}], '2026-12',4000,1000).baseExpenses).toBe(1500);
  });
  it('handles single bonuses, disabled rules and stacking', () => {
    expect(applyTimelineRules([raise,{...raise,id:'r2',unit:'amount',value:100},{...bonus,unit:'amount',value:500,repeat:'once'}], '2026-12',4000,1000).income).toBe(5000);
    expect(applyTimelineRules([{...raise,enabled:false}], '2026-12',4000,1000).income).toBe(4000);
  });
  it('validates saved rules and keeps them through backup and restore', () => {
    expect(isTimelineRules([raise,bonus])).toBe(true);
    expect(isTimelineRules([raise,raise])).toBe(false);
    expect(isTimelineRules([{...raise,endMonth:'2025-01'}])).toBe(false);
    expect(isTimelineRules([{...raise,value:NaN}])).toBe(false);
    const finance = normalizeFinanceState({...DEFAULT_FINANCE_STATE,timelineRules:[raise,bonus]});
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE,finance);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance.timelineRules).toEqual([raise,bonus]);
  });
});
