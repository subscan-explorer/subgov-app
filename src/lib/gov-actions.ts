"use server";

import * as reads from "@/lib/gov-reads";
import { guarded, validateChain, validateAddress } from "@/lib/abuse/actions";
import { batch, integer, text } from "@/lib/abuse/core";
import type { ChainId } from "@/lib/types";
export type { ReferendumBrief, DelegatorRow, DepositRow, DepositPage, NestedVote, VoteStatistics, VoterTag, SearchHit } from "@/lib/gov-reads";

export async function referendumBriefs(chain: ChainId, ids: number[]) {
  return guarded(async () => {
    validateChain(chain);
    const values = batch<number>(ids, 60, integer);
    return { cost: Math.max(1, values.length), read: () => reads.referendumBriefs(chain, values) };
  });
}
export async function receivedDelegations(chain: ChainId, address: string) {
  return guarded(async () => {
    validateChain(chain); validateAddress(address);
    return { cost: 4, read: () => reads.receivedDelegations(chain, address) };
  });
}
export async function accountDeposits(chain: ChainId, address: string, page = 0) {
  return guarded(async () => {
    validateChain(chain); validateAddress(address); integer(page, 10000);
    return { cost: 1, read: () => reads.accountDeposits(chain, address, page) };
  });
}
export async function nestedVotes(chain: ChainId, referendumIndex: number) {
  return guarded(async () => {
    validateChain(chain); integer(referendumIndex);
    return { cost: 4, read: () => reads.nestedVotes(chain, referendumIndex) };
  });
}
export async function voteStatistics(chain: ChainId, referendumIndex: number) {
  return guarded(async () => {
    validateChain(chain); integer(referendumIndex);
    return { cost: 2, read: () => reads.voteStatistics(chain, referendumIndex) };
  });
}
export async function voterTags(chain: ChainId, referendumIndex: number, accounts: string[]) {
  return guarded(async () => {
    validateChain(chain); integer(referendumIndex);
    const values = batch<string>(accounts, 40, validateAddress);
    return { cost: Math.max(1, values.length), read: () => reads.voterTags(chain, referendumIndex, values) };
  });
}
export async function accountIdentities(chain: ChainId, addresses: string[]) {
  return guarded(async () => {
    validateChain(chain);
    const values = batch<string>(addresses, 12, validateAddress);
    return { cost: Math.max(1, values.length), read: () => reads.accountIdentities(chain, values) };
  });
}
export async function governanceSearch(chain: ChainId, key: string) {
  return guarded(async () => {
    validateChain(chain); text(key, 100);
    return { cost: 3, read: () => reads.governanceSearch(chain, key.trim()) };
  });
}
