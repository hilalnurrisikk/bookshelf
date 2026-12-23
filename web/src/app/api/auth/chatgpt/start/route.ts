import { NextResponse, type NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const purpose = request.nextUrl.searchParams.get('purpose') ?? 'login';
  const returnTo =
    purpose === 'link' || purpose === 'plan_usage' ? '/settings' : '/login';
  return NextResponse.redirect(
    `${request.nextUrl.origin}${returnTo}?chatgpt=not_configured`
  );
}
