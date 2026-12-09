import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic gate: redirect signed-out visitors away from private areas.
 * This only checks for the session cookie — the real authorization (valid session,
 * role, permissions) happens server-side in every page/service via guards.
 */
const PROTECTED = ["/account", "/seller", "/admin", "/rider", "/checkout", "/cart", "/messages", "/notifications", "/pay"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = req.cookies.has("plk_session");

  if (!hasSession && PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const res = NextResponse.next();
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self)");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|img/|files/|api/webhooks|api/cron).*)"],
};
