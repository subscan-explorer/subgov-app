"use client";
import * as actions from "@/lib/gov-actions";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/abuse/result";
export type { ReferendumBrief, DelegatorRow, DepositRow, DepositPage, NestedVote, VoteStatistics, VoterTag, SearchHit } from "@/lib/gov-reads";

function read<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>) {
  return async (...args: A): Promise<T> => {
    const result = await action(...args);
    if (!result.ok) {
      toast.error(result.error.message, { id: "governance-query-error" });
      throw new Error(result.error.message);
    }
    return result.data;
  };
}
export const referendumBriefs = read(actions.referendumBriefs);
export const receivedDelegations = read(actions.receivedDelegations);
export const accountDeposits = read(actions.accountDeposits);
export const nestedVotes = read(actions.nestedVotes);
export const voteStatistics = read(actions.voteStatistics);
export const voterTags = read(actions.voterTags);
export const accountIdentities = read(actions.accountIdentities);
export const governanceSearch = read(actions.governanceSearch);
