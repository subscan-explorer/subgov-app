"use client";

import { AccountGate } from "@/components/account-gate";
import { ReceivedDelegations } from "@/components/received-delegations";
import { useChainHref } from "@/hooks/use-chain-href";

export default function Page() {
  const chainHref = useChainHref();
  return (
    <AccountGate title="Received delegations" active="/delegation/mine/" back={{ href: chainHref("/delegation/mine/"), label: "My delegations" }}>
      {({ account, chain }) => (
        <ReceivedDelegations chain={chain} address={account} />
      )}
    </AccountGate>
  );
}
