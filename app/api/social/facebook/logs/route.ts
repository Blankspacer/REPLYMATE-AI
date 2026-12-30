import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, getWebhookLogsForSession } from '@/lib/oauth';

export async function GET(request: NextRequest) {
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionId) {
    return NextResponse.json({ logs: [] });
  }
  const logs = getWebhookLogsForSession(sessionId);
  return NextResponse.json({ logs });
}
