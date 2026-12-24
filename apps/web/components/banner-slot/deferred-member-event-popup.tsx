"use client";

import dynamic from "next/dynamic";

// The popup draws nothing on the first screen: it waits for the member check and a request first. Its code (and the schema library under it)
// comes as its own chunk right after the page hydrates instead of inside the shared layout code, so it still claims the one auto-popup slot ahead of the idle-time promotions.
const MemberEventPopup = dynamic(() => import("./member-event-popup").then(module => module.MemberEventPopup), { ssr: false });

export function DeferredMemberEventPopup() {
  return <MemberEventPopup />;
}
