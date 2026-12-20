import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

// While a super admin is "viewing as" a user, the browser holds that user's
// session plus this signed cookie naming the admin, so Exit can switch back.
export const VIEW_AS_COOKIE = "spectra_view_as";
const MAX_AGE = 60 * 60 * 2; // two hours

// "look": see their account, every change is blocked (the default for support calls).
// "act": full access, anything done is done as them. Cookies from before modes existed are "act".
export type ViewAsMode = "look" | "act";
export type ViewAs = {
  adminId: string;
  targetId: string;
  targetName: string;
  companyName: string;
  companyId: string;
  startedAt: number;
  mode?: ViewAsMode;
};

// Set for a few seconds after a blocked change so the banner can say why nothing happened.
export const LOOK_BLOCKED_COOKIE = "spectra_look_blocked";

const secret = () => process.env.VIEW_AS_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY!;
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export async function setViewAsCookie(value: ViewAs) {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  (await cookies()).set(VIEW_AS_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function readViewAs(): Promise<ViewAs | null> {
  const raw = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  if (!raw) return null;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString()) as ViewAs;
    return Date.now() - value.startedAt < MAX_AGE * 1000 ? value : null;
  } catch {
    return null;
  }
}

export async function clearViewAsCookie() {
  (await cookies()).delete(VIEW_AS_COOKIE);
}

export const viewAsMode = (value: ViewAs) => value.mode ?? "act";

// Called at the start of everything that changes data for a buyer or vendor (requireBuyer,
// requireSeller and the shared account/support/license/import actions). Page renders pass
// straight through; a server action during a look-only session is stopped before it runs and
// sends the browser back to the page it came from. Next follows that redirect with a fresh
// GET that carries no action header, so this can't loop.
export async function blockChangesWhenLookOnly() {
  const requestHeaders = await headers();
  if (!requestHeaders.has("next-action")) return;
  const viewAs = await readViewAs();
  if (!viewAs || viewAsMode(viewAs) !== "look") return;

  (await cookies()).set(LOOK_BLOCKED_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 15 });
  redirect(sameOriginPath(requestHeaders.get("referer"), requestHeaders.get("host")) ?? "/dashboard");
}

// Path + query of a same-site URL, or null: never redirect off-site from a header.
export function sameOriginPath(url: string | null, host: string | null) {
  if (!url || !host) return null;
  try {
    const parsed = new URL(url);
    return parsed.host === host ? `${parsed.pathname}${parsed.search}` : null;
  } catch {
    return null;
  }
}
