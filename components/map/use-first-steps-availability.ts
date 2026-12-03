"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { inboxOpenStore } from "@/components/chat/inbox/inbox-store";
import { authFlowStore, showRequestsListStore } from "@/lib/auth/client";
import { placementOpenStore } from "@/lib/placement/client";
import { profileEditorStore } from "@/lib/profile/client";
import { useSidePanelOpen } from "@/lib/requests/side-panel";
import { useStore } from "@/lib/store";

export const useFirstStepsAvailability = (targetAvailable = true) => {
  const pathname = usePathname();
  const auth = useStore(authFlowStore);
  const inbox = useStore(inboxOpenStore);
  const requests = useStore(showRequestsListStore);
  const placement = useStore(placementOpenStore);
  const profile = useStore(profileEditorStore);
  const sidePanel = useSidePanelOpen();
  const skipAutomatic = useRef(false);

  // The map's navigation effects consume these parameters during hydration.
  useLayoutEffect(() => {
    const params = new URLSearchParams(window.location.search);
    skipAutomatic.current = params.has("open") || params.has("auth");
  }, []);

  return {
    available: targetAvailable && pathname === "/" && !auth && !inbox && !requests && !placement && !profile && !sidePanel,
    skipAutomatic,
  };
};
