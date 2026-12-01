import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { ProtectionError, batch, integer, settledMap } from '../src/lib/abuse/core.ts';

const rootURL=new URL('../src/',import.meta.url);
registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.startsWith(rootURL.href)&&specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);
  return next(specifier,context);
}});
const { QueryLimiter } = await import('../src/lib/abuse/limiter.ts');
const limits={actionRate:60, actionBurst:2, upstreamRate:60, upstreamBurst:2, concurrency:1};
let clock=0;
const limiter=new QueryLimiter(limits,()=>clock,2);
assert.equal(limiter.action('a',2),0);
assert.throws(()=>limiter.action('a',1),error=>error.code==='limited'&&error.retryAfter===1);
assert.equal(limiter.action('b',1),0);
assert.throws(()=>limiter.action('c',1),ProtectionError,'table has a hard bound and does not evict active quotas');
clock=1000;
assert.equal(limiter.action('a',1),0,'tokens refill gradually');
clock=3000;
assert.equal(limiter.action('c',1),0,'fully replenished idle buckets are reclaimed');
const first=limiter.upstreamRequest();
assert.throws(()=>limiter.upstreamRequest(),error=>error.retryAfter===1,'concurrency rejects before consuming budget');
first.release(); first.release(); // Release is idempotent.
const second=limiter.upstreamRequest(); second.release();
assert.throws(()=>limiter.upstreamRequest(),ProtectionError,'budget still enforced after release');
clock+=1000;
limiter.upstreamRequest().release();
assert.ok(limiter.action('observer',3,true)>0,'observe records but admits over-budget traffic');
assert.equal(new QueryLimiter(limits,()=>clock).action('a',1),0,'replica/restart budgets are intentionally independent');
assert.throws(()=>new QueryLimiter({...limits,upstreamRate:NaN}),ProtectionError);

let active=0, peak=0;
const results=await settledMap([1,2,3,4,5,6,7,8], async value=>{
  peak=Math.max(peak,++active); await new Promise(resolve=>setTimeout(resolve,5)); active--; return value*2;
},3);
assert.equal(peak,3); assert.deepEqual(results.map(r=>r.value),[2,4,6,8,10,12,14,16]);
await assert.rejects(settledMap([1,2,3],async()=>{throw new ProtectionError('limited');}),ProtectionError);
for(const bad of [null,{},[NaN],[-1],[1.5],[1,2,3],Array(2)]) assert.throws(()=>batch(bad,2,integer),ProtectionError);
assert.deepEqual(batch([2,2],2,integer),[2]);
  // Exercise real exported actions, admission and client-result semantics; only the read model is mocked.
  globalThis.abuseTest={headers:new Headers(), reads:0, fetches:0};
  const root=new URL('../src/',import.meta.url);
  registerHooks({resolve(specifier,context,next){
    const mocks={
      'server-only':'export {};',
      'next/headers':'export const headers=async()=>{globalThis.abuseTest.headerReads=(globalThis.abuseTest.headerReads??0)+1;return globalThis.abuseTest.headers;};',
      'next/cache':'export const unstable_cache=(fn)=>fn;',
      '@/lib/gov-reads': 'export const referendumBriefs=async()=>{globalThis.abuseTest.reads++;return []}; export const accountDeposits=referendumBriefs, receivedDelegations=referendumBriefs, nestedVotes=referendumBriefs, voteStatistics=referendumBriefs, voterTags=referendumBriefs, accountIdentities=referendumBriefs, governanceSearch=referendumBriefs;',
    };
    if(specifier in mocks)return {url:'data:text/javascript,'+encodeURIComponent(mocks[specifier]),shortCircuit:true};
    if(specifier.startsWith('@/'))return next(new URL(specifier.slice(2)+'.ts',root).href,context);
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);
    return next(specifier,context);
  }});
  Object.assign(process.env,{SUBGOV_ABUSE_MODE:'enforce',SUBGOV_ACTION_RATE:'1',SUBGOV_ACTION_BURST:'2',SUBGOV_TRUSTED_IP_HEADER:'x-trusted-client-ip',SUBGOV_UPSTREAM_RATE:'1',SUBGOV_UPSTREAM_BURST:'2',SUBGOV_UPSTREAM_CONCURRENCY:'1'});
  const actions=await import('../src/lib/gov-actions.ts');
  for(const args of [['invalid',[1]],['polkadot',null],['polkadot',Array(61).fill(1)],['polkadot',[-1]]]) {
    assert.equal((await actions.referendumBriefs(...args)).error.code,'invalid');
  }
  assert.equal((await actions.accountDeposits('polkadot','bad-address',0)).error.code,'invalid');
  const address = '0x' + '11'.repeat(32);
  for (const result of [
    await actions.accountDeposits('polkadot', address, -1),
    await actions.receivedDelegations('polkadot', {}),
    await actions.nestedVotes('polkadot', Infinity),
    await actions.voteStatistics('polkadot', '1'),
    await actions.voterTags('polkadot', 1, Array(41).fill(address)),
    await actions.accountIdentities('polkadot', Array(13).fill(address)),
    await actions.governanceSearch('polkadot', 'a'.repeat(101)),
  ]) assert.equal(result.error.code, 'invalid');
  assert.equal(globalThis.abuseTest.reads,0);
  assert.equal((await actions.referendumBriefs('polkadot',[1,2])).ok,true);
  // Missing/invalid forwarding data always shares a bucket, rather than bypassing admission.
  globalThis.abuseTest.headers.set('x-forwarded-for','1.2.3.4');
  assert.equal((await actions.referendumBriefs('polkadot',[1])).error.code,'limited');
  globalThis.abuseTest.headers.set('x-trusted-client-ip','1.2.3.4, 5.6.7.8');
  assert.equal((await actions.referendumBriefs('polkadot',[1])).error.code,'limited');
  const { referendumVoteAnalysis } = await import('../src/lib/vote-analysis-actions.ts');
  assert.match((await referendumVoteAnalysis('invalid', 1)).error, /Invalid query/);
  assert.match((await referendumVoteAnalysis('polkadot', 1)).error, /Too many queries/);
  globalThis.abuseTest.headers.set('x-trusted-client-ip','127.0.0.2');
  assert.equal((await actions.referendumBriefs('polkadot',[1])).ok,true);

  Object.assign(process.env,{SUBSCAN_API_SOURCE:'subscan',SUBSCAN_API_KEY:'test-placeholder',SUBGOV_UPSTREAM_RATE:'1',SUBGOV_UPSTREAM_BURST:'2',SUBGOV_UPSTREAM_CONCURRENCY:'1'});
  globalThis.fetch=async()=>{globalThis.abuseTest.fetches++;await new Promise(resolve=>setTimeout(resolve,10));return new Response('{"code":0,"data":{}}');};
  const {subscan}=await import('../src/lib/pubfi.ts');
  await Promise.all(Array.from({length:10},()=>subscan('polkadot','scan/test',{page:0})));
  assert.equal(globalThis.abuseTest.fetches,1,'concurrent identical misses share an HTTP call');
  globalThis.fetch=async()=>{globalThis.abuseTest.fetches++;return new Response('{}',{status:503});};
  await assert.rejects(subscan('polkadot','scan/test',{page:1}),error=>error.code==='limited');
  assert.equal(globalThis.abuseTest.fetches,2,'retries also consume global budget');

process.env.SUBGOV_ABUSE_MODE='off';
assert.equal((await actions.referendumBriefs('polkadot',[1])).ok,true,'explicit off bypasses admission');
process.env.SUBGOV_ABUSE_MODE='invalid';
assert.equal((await actions.referendumBriefs('polkadot',[1])).error.code,'unavailable','bad policy fails safely');
console.log('Abuse protection: weighted budgets, refill, concurrency, bounded client table/workers, validation, safe errors, single-flight and retry accounting passed');

// Independent layers preserve the legacy fallback while allowing ingress-owned IP limits.
const { mode, actionBudget, upstreamBudget } = await import('../src/lib/abuse/server.ts');
for (const name of ['SUBGOV_ABUSE_MODE','SUBGOV_ACTION_MODE','SUBGOV_UPSTREAM_MODE']) delete process.env[name];
assert.equal(mode('action'),'off'); assert.equal(mode('upstream'),'off');
for (const legacy of ['off','observe','enforce']) {
  process.env.SUBGOV_ABUSE_MODE=legacy;
  assert.equal(mode('action'),legacy); assert.equal(mode('upstream'),legacy);
  for (const action of ['off','observe','enforce']) for (const upstream of ['off','observe','enforce']) {
    process.env.SUBGOV_ACTION_MODE=action; process.env.SUBGOV_UPSTREAM_MODE=upstream;
    assert.equal(mode('action'),action); assert.equal(mode('upstream'),upstream);
  }
  delete process.env.SUBGOV_ACTION_MODE; delete process.env.SUBGOV_UPSTREAM_MODE;
}
process.env.SUBGOV_ABUSE_MODE='enforce';
process.env.SUBGOV_ACTION_MODE='off';
assert.equal(mode('upstream'),'enforce','unset override still inherits');
for (const invalid of ['', 'invalid']) {
  delete process.env.SUBGOV_UPSTREAM_MODE;
  process.env.SUBGOV_ACTION_MODE=invalid;
  assert.throws(()=>mode('action'),ProtectionError);
  assert.equal(mode('upstream'),'enforce','bad action mode does not alter upstream mode');
  process.env.SUBGOV_ACTION_MODE='off'; process.env.SUBGOV_UPSTREAM_MODE=invalid;
  assert.throws(()=>mode('upstream'),ProtectionError);
  assert.equal(mode('action'),'off');
}
const resetLimits=()=>{globalThis.subgovQueryProtection.limiters={};};
resetLimits();
Object.assign(process.env,{SUBGOV_ACTION_MODE:'off',SUBGOV_UPSTREAM_MODE:'enforce',SUBGOV_ACTION_RATE:'invalid',SUBGOV_UPSTREAM_RATE:'1',SUBGOV_UPSTREAM_BURST:'2',SUBGOV_UPSTREAM_CONCURRENCY:'1'});
delete process.env.SUBGOV_TRUSTED_IP_HEADER;
const headerReads=globalThis.abuseTest.headerReads;
const unknownBefore=globalThis.subgovQueryProtection.metrics.unknown_client;
for(let i=0;i<5;i++)assert.equal((await actions.referendumBriefs('polkadot',[1])).ok,true);
assert.equal(globalThis.abuseTest.headerReads,headerReads,'action off does not consult request headers');
assert.equal(globalThis.subgovQueryProtection.metrics.unknown_client,unknownBefore);
assert.equal(globalThis.subgovQueryProtection.limiters.action,undefined,'no fallback client bucket');
assert.equal((await actions.referendumBriefs('invalid',[1])).error.code,'invalid','validation stays on');
const release=await upstreamBudget();
await assert.rejects(upstreamBudget(),error=>error.code==='limited','upstream concurrency stays enforced');
await release();
const release2=await upstreamBudget(); await release2();
await assert.rejects(upstreamBudget(),error=>error.code==='limited','upstream total stays enforced');
process.env.SUBGOV_UPSTREAM_MODE='observe';
await (await upstreamBudget())();
assert.ok(globalThis.subgovQueryProtection.metrics.upstream_would_limit>0);
resetLimits();
Object.assign(process.env,{SUBGOV_ACTION_MODE:'enforce',SUBGOV_UPSTREAM_MODE:'off',SUBGOV_ACTION_RATE:'1',SUBGOV_UPSTREAM_RATE:'invalid'});
await actionBudget(2);
await assert.rejects(actionBudget(1),error=>error.code==='limited');
for(let i=0;i<5;i++)await (await upstreamBudget())();
assert.equal(globalThis.subgovQueryProtection.limiters.upstream,undefined);
console.log('Independent modes: legacy compatibility, overrides, invalid modes, disabled-layer isolation, validation, total/concurrency enforcement and observation passed');
