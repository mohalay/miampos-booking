import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|json|xml|txt)$).*)',
  ],
};

const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'cc', 'booking', 'api', 'admin']);

export default function proxy(req: NextRequest) {
  const url = req.nextUrl.clone();
  const rawHost = (req.headers.get('host') || 'localhost:3000').toLowerCase();
  const hostname = rawHost.split(':')[0];
  const rootDomain = (process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'miampos.com').toLowerCase();

  const isIpAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);

  let subdomainSlug: string | null = null;
  if (
    !isIpAddress &&
    hostname.includes('.') &&
    !hostname.includes('localhost') &&
    !hostname.endsWith('.vercel.app') &&
    hostname !== rootDomain
  ) {
    if (hostname.endsWith(`.${rootDomain}`)) {
      const sub = hostname.slice(0, -(rootDomain.length + 1)).split('.')[0];
      if (sub && !RESERVED_SUBDOMAINS.has(sub)) {
        subdomainSlug = sub;
      }
    } else {
      const sub = hostname.split('.')[0];
      if (sub && !RESERVED_SUBDOMAINS.has(sub)) {
        subdomainSlug = sub;
      }
    }
  }

  if (!subdomainSlug) {
    return NextResponse.next();
  }

  const pathParts = url.pathname.split('/').filter(Boolean);
  if (pathParts[0]?.toLowerCase() === subdomainSlug) {
    return NextResponse.next();
  }

  url.pathname =
    url.pathname === '/' ? `/${subdomainSlug}` : `/${subdomainSlug}${url.pathname}`;

  return NextResponse.rewrite(url);
}
