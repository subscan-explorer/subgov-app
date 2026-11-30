import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL?.includes('/src/') && !/\.[a-z]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });
const { collectAnalysisRows, aggregateVoteAnalysis } = await import('../src/lib/vote-analysis.ts');
const row = (address, overrides = {}) => ({account:{address},status:'Ayes',amount:'100',votes:'10',conviction:'None',voting_time:1795046400,...overrides});
const sum = buckets => buckets.reduce((n,b)=>n+b.values.reduce((a,v)=>a+v,0),0);
// Exact denomination boundaries, including subunit, zero and the unbounded tail.
{
 const values=['0','99','100','999','1000','9999','10000','100000000','999999999999999999999999'];
 const data=aggregateVoteAnalysis(values.map((amount,i)=>row(String(i),{amount,votes:amount})),2);
 assert.deepEqual(data.capital.map(b=>b.values[0]),[2,2,2,1,0,0,0,2]);
 assert.equal(sum(data.capital),values.length);
 assert.equal(data.direct,values.length);
}
// Split positions count one unique account, are separate from standard conviction,
// and Abstain capital is never turned into weighted votes. Delegates never enter direct charts.
{
 const data=aggregateVoteAnalysis([
  row('split',{amount:'1000',votes:'100'}),
  row('split',{status:'Nays',amount:'2000',votes:'200'}),
  row('split',{status:'Abstains',amount:'3000',votes:'3000'}),
  row('abstain',{status:'Abstains',amount:'100',voting_time:0}),
  row('delegate',{delegate_account:{address:'split'},amount:'9000000',votes:'54000000',conviction:'Locked6x'}),
  row('standard',{conviction:'Locked2x',amount:'100',votes:'200'}),
 ],2);
 assert.equal(data.direct,3);assert.equal(data.delegated,1);
 assert.deepEqual(data.participation,[2,1,2]);
 assert.equal(sum(data.capital),5);assert.equal(sum(data.power),3);
 assert.deepEqual(data.convictionAccounts[7].values,[1,1,0]);
 assert.deepEqual(data.convictionPower[7].values,[1,2,0]);
 assert.deepEqual(data.convictionAccounts[2].values,[1,0,0]);
 assert.equal(data.missingDates,1);assert.equal(sum(data.dates),4);
}
// Preserve calendar gaps and UTC boundaries; never claim missing dates are zero turnout.
{
 const data=aggregateVoteAnalysis([row('a',{voting_time:Date.parse('2026-11-19T23:59:59Z')/1000}),row('b',{voting_time:Date.parse('2026-11-21T00:00:00Z')/1000})],10);
 assert.deepEqual(data.dates.map(b=>b.label),['2026-11-19','2026-11-20','2026-11-21']);
 assert.deepEqual(data.dates[1].values,[0,0,0]);
 assert.equal(aggregateVoteAnalysis([],12).dates.length,0);
 assert.throws(()=>aggregateVoteAnalysis([row('a',{votes:'not available'})],10));
 assert.throws(()=>aggregateVoteAnalysis([row('a',{conviction:'unknown'})],10));
 assert.throws(()=>aggregateVoteAnalysis([row('a',{conviction:7})],10));
 assert.throws(()=>aggregateVoteAnalysis([row('a'),row('a')],10));
}
// All pages are required. Missing, overlapping, drifting, failed and oversized results are rejected.
{
 const source=Array.from({length:43},(_,i)=>row(String(i)));
 const page=p=>({code:0,data:{count:source.length,list:source.slice(p*20,p*20+20)}});
 assert.equal((await collectAnalysisRows(async p=>page(p))).length,43);
 for(const bad of [
  p=>p===1?{code:1}:page(p),
  p=>p===1?{code:0,data:{count:44,list:source.slice(20,40)}}:page(p),
  p=>p===1?{code:0,data:{count:43,list:source.slice(0,20)}}:page(p),
  p=>p===2?{code:0,data:{count:43,list:[]}}:page(p),
 ]) await assert.rejects(collectAnalysisRows(async p=>bad(p)));
 await assert.rejects(collectAnalysisRows(async()=>({code:0,data:{list:[]}})));
 await assert.rejects(collectAnalysisRows(async()=>({code:0,data:{count:5001,list:[]}})));
 assert.deepEqual(await collectAnalysisRows(async()=>({code:0,data:{count:0,list:[]}})),[]);
}
hook.deregister();
console.log('Vote analysis: boundaries, split votes, delegation exclusion, UTC dates and complete pagination passed.');
