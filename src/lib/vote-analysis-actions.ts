"use server";

import { guarded, validateChain } from "@/lib/abuse/actions";
import { integer, rethrowProtection } from "@/lib/abuse/core";
import { actionBudget } from "@/lib/abuse/server";
import { governanceRequest, SUBSCAN_PAGE_SIZE } from "@/lib/pubfi";
import { aggregateVoteAnalysis, collectAnalysisRows, type AnalysisPage, type VoteAnalysis } from "@/lib/vote-analysis";
import { governanceChains } from "@/lib/chains";
import type { ChainId } from "@/lib/types";

export async function referendumVoteAnalysis(chain: ChainId, referendumIndex: number): Promise<{ data: VoteAnalysis | null; error?: string }> {
  const result = await guarded(async () => {
    validateChain(chain);
    integer(referendumIndex);
    return { cost: 1, read: async () => {
      try {
        const rows = await collectAnalysisRows(async page => {
          // Charge each page, including cache hits, so a large analysis cannot bypass client budgets.
          await actionBudget(1);
          return governanceRequest<AnalysisPage>(chain, "scan/referenda/votes", {
            referendum_index: referendumIndex, page, row: SUBSCAN_PAGE_SIZE, order: "desc", valid: "valid",
          });
        }, SUBSCAN_PAGE_SIZE);
        return { data: aggregateVoteAnalysis(rows, governanceChains[chain].decimals) };
      } catch (error) {
        rethrowProtection(error);
        return { data: null, error: "Complete vote statistics could not be loaded. The index may be updating, unavailable, or too large to analyze here. No partial totals are shown." };
      }
    } };
  });
  return result.ok ? result.data : { data: null, error: result.error.message };
}
