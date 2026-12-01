import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { encodeAddress } from '@polkadot/util-crypto';
const lib = new URL('../src/lib/', import.meta.url);
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('@/lib/')) return next(new URL(`${specifier.slice(6)}.ts`, lib).href, context);
  return next(specifier, context);
}});
const { batchAccountIdentities } = await import('../src/lib/account-identities.ts');
const { ProtectionError } = await import('../src/lib/abuse/core.ts');
const addresses = Array.from({length: 12}, (_, i) => encodeAddress(new Uint8Array(32).fill(i + 1), 42));
let batchCalls = 0, previews = [];
const result = await batchAccountIdentities([addresses[0], addresses[1], addresses[2], addresses[0]], {
  accounts: async input => {
    batchCalls++; assert.equal(input.length, 3);
    return [
      {address: encodeAddress(new Uint8Array(32).fill(1), 0), account_display: {people: {display: ' Alice '}}},
      {address: addresses[1], account_display: {display: 'tag only', identity: false}},
    ];
  },
  preview: async address => {previews.push(address); return 'Bob';},
});
assert.deepEqual(result, {[addresses[0]]: 'Alice', [addresses[2]]: 'Bob'});
assert.equal(batchCalls, 1);
assert.deepEqual(previews, [addresses[2]]);
let active = 0, peak = 0;
assert.equal(Object.keys(await batchAccountIdentities(addresses, {
  accounts: async () => { throw new Error('batch unavailable'); },
  preview: async address => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2)); active--;
    if (address === addresses[0]) throw new Error('preview unavailable');
    return address === addresses[1] ? null : 'Name';
  },
})).length, 10);
assert.equal(peak, 4);
const limited = new ProtectionError('limited', 1);
let fallbackCalled = false;
await assert.rejects(batchAccountIdentities([addresses[0]], {
  accounts: async () => { throw limited; }, preview: async () => { fallbackCalled = true; return null; },
}), error => error === limited);
assert.equal(fallbackCalled, false);
await assert.rejects(batchAccountIdentities([addresses[0]], {
  accounts: async () => [], preview: async () => { throw limited; },
}), error => error === limited);
assert.deepEqual(await batchAccountIdentities([], {
  accounts: async () => {throw new Error('should not query');}, preview: async () => {throw new Error('should not query');},
}), {});
console.log('Account identity batching: SS58 normalization, duplicate/missing/unnamed accounts, partial failure, bounded fallbacks and protection propagation passed');

// Exercise the production adapter, including preview response shape and no optional enrichments.
globalThis.identityRequests = [];
globalThis.identityRequest = async (_network, path, body) => {
  globalThis.identityRequests.push({path, body});
  if (path === 'v2/scan/accounts') return {code: 0, data: {list: [
    {address: addresses[0], account_display: {people: {display: 'Alice'}}},
  ]}};
  assert.equal(path, 'v2/scan/search/preview');
  assert.deepEqual(Object.keys(body), ['key']);
  return {code: 0, data: {account: {indexed: false, account_display: {people: {display: 'Bob'}}}}};
};
const adapterHooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === '@/lib/pubfi') return {shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export const governanceRequest = (...args) => globalThis.identityRequest(...args); export const subscan = governanceRequest; export const subscanApi = {}; export const SUBSCAN_PAGE_SIZE = 20;')};
  if (specifier === '@/lib/network-server') return {shortCircuit: true, url: 'data:text/javascript,export const activeNetwork = async () => "polkadot";'};
  return next(specifier, context);
}});
const {peopleLive} = await import('../src/lib/subscan-people.ts');
assert.deepEqual(await peopleLive.accountIdentities(addresses.slice(0, 2), 'polkadot'), {[addresses[0]]: 'Alice', [addresses[1]]: 'Bob'});
assert.deepEqual(globalThis.identityRequests, [
  {path: 'v2/scan/accounts', body: {address: addresses.slice(0, 2), page: 0, row: 2}},
  {path: 'v2/scan/search/preview', body: {key: addresses[1]}},
]);
assert.equal(await peopleLive.accountIdentity(addresses[1], 'polkadot'), 'Bob');
adapterHooks.deregister();
console.log('Production identity adapter: one batch, preview for missing rows and single-account preview passed');
