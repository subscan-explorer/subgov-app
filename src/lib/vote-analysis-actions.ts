"use server";

import { parseChainParam } from "@/lib/chain-query";
import { governanceRequest, SUBSCAN_PAGE_SIZE } from "@/lib/pubfi";
import { aggregateVoteAnalysis, collectAnalysisRows, type AnalysisPage, type VoteAnalysis } from "@/lib/vote-analysis";
import { governanceChains } from "@/lib/chains";
import type { ChainId } from "@/lib/types";

export async function referendumVoteAnalysis(chain: ChainId, referendumIndex: number): Promise<{ data: VoteAnalysis | null; error?: string }> {
  if (!Number.isSafeInteger(referendumIndex) || referendumIndex < 0) return { data: null, error: "Invalid referendum." };
  try {
    const network = parseChainParam(chain);
    const rows = await collectAnalysisRows(page => governanceRequest<AnalysisPage>(network, "scan/referenda/votes", {
      referendum_index: referendumIndex, page, row: SUBSCAN_PAGE_SIZE, order: "desc", valid: "valid",
    }), SUBSCAN_PAGE_SIZE);
    return { data: aggregateVoteAnalysis(rows, governanceChains[network].decimals) };
  } catch {
    return { data: null, error: "Complete vote statistics could not be loaded. The index may be updating, unavailable, or too large to analyze here. No partial totals are shown." };
  }
}
