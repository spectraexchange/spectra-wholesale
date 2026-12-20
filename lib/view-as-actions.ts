"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { createServiceClient } from "@/lib/supabase/server";
import { readViewAs, sameOriginPath, setViewAsCookie, type ViewAsMode } from "@/lib/view-as";

// Switches a running "view as" session between look-only and full access, from the banner.
// The browser is signed in as the customer here, so the signed cookie (not the session)
// proves an admin started it; the admin must still be a super admin.
export async function setViewAsMode(mode: ViewAsMode) {
  const viewAs = await readViewAs();
  const requestHeaders = await headers();
  const back = sameOriginPath(requestHeaders.get("referer"), requestHeaders.get("host")) ?? "/dashboard";
  if (!viewAs) redirect(back);

  const { data: admin } = await createServiceClient().from("profiles").select("role").eq("id", viewAs.adminId).single();
  if (admin?.role !== "super_admin") redirect("/auth/exit-view-as");

  const next: ViewAsMode = mode === "act" ? "act" : "look";
  // Keeps startedAt, so switching never extends the two-hour limit
  await setViewAsCookie({ ...viewAs, mode: next });
  await audit({
    adminId: viewAs.adminId,
    action: "view_as_mode",
    companyId: viewAs.companyId,
    userId: viewAs.targetId,
    details: { name: viewAs.targetName, mode: next === "look" ? "look only" : "full access" },
  });
  redirect(back);
}
