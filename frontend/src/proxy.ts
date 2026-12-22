import { type NextRequest, NextResponse } from "next/server";

/**
 * The admin page needs its own sign-in: without the admin cookie, every admin page sends you to the login
 * first, before anything renders. The pages then check the session itself with the API (lib/admin.ts),
 * so an old or made-up cookie gets no further.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has("fv_admin")) return NextResponse.next();
  const login = new URL("/admin/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/admin", "/admin/((?!login).*)"],
};
