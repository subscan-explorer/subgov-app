import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import React from 'react';
import { act, create } from 'react-test-renderer';
import ts from 'typescript';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = new URL('../src/', import.meta.url);
const mocks = {
  '@/hooks/use-chain-href': `export const useChain=()=>({id:'kusama',symbol:'KSM',decimals:12}); export const useChainHref=()=>path=>path+'?chain=kusama';`,
  'next/link': `import React from '${import.meta.resolve('react')}'; export default function Link(props){return React.createElement('a',props,props.children);}`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (mocks[specifier]) return {url:`data:text/javascript,${encodeURIComponent(mocks[specifier])}`,shortCircuit:true};
    if (specifier.startsWith('@/')) {
      const path = new URL(specifier.slice(2),root).href;
      return next(path + (existsSync(new URL(path+'.ts'))?'.ts':'.tsx'),context);
    }
    if (specifier.startsWith('.') && context.parentURL?.startsWith(root.href) && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(specifier+'.ts',context);
    return next(specifier,context);
  },
  load(url,context,next) {
    if(url.endsWith('.tsx')) return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText};
    return next(url,context);
  },
});
const { VoteBubbles } = await import('../src/components/vote-bubbles.tsx');
const addrA='5AccountAddressForLargestDirectVoter111111111111111';
const addrB='5AccountAddressForSmallAbstainVoter2222222222222222';
const votes=[
 {voter:addrA,identity:'Alice with a long identity',side:'Aye',amount:'1000000000000',conviction:'Locked2x',at:''},
 {voter:addrB,side:'Abstain',amount:'1',conviction:'—',at:''},
];
let tree;
await act(async()=>{tree=create(React.createElement(VoteBubbles,{votes,nested:null}));});
const link=()=>tree.root.findByType('a');
const buttons=()=>tree.root.findAllByType('button');
assert.equal(buttons().length,2); // Even sub-display-precision balances remain selectable.
assert.equal(link().children.join(''),addrA); // Default details identify the largest bubble.
assert.match(link().props.href,/chain=kusama$/);
assert.equal(tree.root.findAllByProps({className:'vote-bubble-address'}).length,2);
assert.ok(buttons().every(b=>b.props['aria-label'].includes('5AccountAddress')));
await act(async()=>buttons()[1].props.onClick());
assert.equal(link().children.join(''),addrB);
assert.match(buttons()[1].props['aria-label'],/KSM support/);
assert.equal(buttons()[1].props['aria-pressed'],true);
await act(async()=>tree.root.findByType('select').props.onChange({target:{value:`${addrA}:Aye`}}));
assert.equal(link().children.join(''),addrA);
// A changed page must not keep showing details of a voter no longer present.
const nested=[{address:'5NestedAddress3333333333333333333333333333',display:'Nested voter',side:'Nay',votes:'3000000000000',delegations:[{address:'delegator',amount:'1',votes:'1'}]}];
await act(async()=>tree.update(React.createElement(VoteBubbles,{votes:[],nested})));
assert.equal(link().children.join(''),nested[0].address);
assert.match(buttons()[0].props['aria-label'],/1 delegations/);
// Split positions remain independently selectable, even for the same address.
await act(async()=>tree.update(React.createElement(VoteBubbles,{votes:[],nested:[nested[0],{...nested[0],side:'Aye',votes:'2000000000000'}]})));
await act(async()=>buttons()[1].props.onClick());
assert.equal(tree.root.findByType('select').props.value,`${nested[0].address}:Aye`);
await act(async()=>tree.update(React.createElement(VoteBubbles,{votes:[],nested:null})));
assert.equal(tree.root.findAllByType('a').length,0);
assert.equal(tree.root.findByType('p').children.join(''),'No votes to chart yet.');
await act(async()=>tree.unmount());
hooks.deregister();
console.log('Bubble voter labels, selection, account links, split positions, tiny balances and stale selection checks passed.');
