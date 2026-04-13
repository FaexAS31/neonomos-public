import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = await getToken({ req: request });

  // Redirect authenticated users away from auth pages
  // Exception: allow access to verificar-email (may need to verify after login)
  if (pathname.startsWith("/auth")) {
    if (token && !pathname.startsWith("/auth/verificar-email")) {
      return NextResponse.redirect(new URL("/app", request.url));
    }
    return NextResponse.next();
  }

  // Protect /app/* routes — require authentication + active subscription/trial
  if (pathname.startsWith("/app")) {
    if (!token) {
      const loginUrl = new URL("/auth/login", request.url);
      loginUrl.searchParams.set("callbackUrl", pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Redirect unverified users to email verification page
    if (!token.emailVerified) {
      const verifyUrl = new URL("/auth/verificar-email", request.url);
      verifyUrl.searchParams.set("email", token.email || "");
      return NextResponse.redirect(verifyUrl);
    }

    // Allow /app/cuenta through so expired users can subscribe
    if (pathname !== "/app/cuenta") {
      const status = token.subscriptionStatus;
      const trialEndsAt = token.trialEndsAt;
      const hasAccess =
        status === "active" ||
        (status === "trialing" && new Date(trialEndsAt) >= new Date());
      if (!hasAccess) {
        return NextResponse.redirect(new URL("/app/cuenta", request.url), 307);
      }
    }

    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/auth/:path*"],
};
