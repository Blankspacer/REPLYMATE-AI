import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  GRAPH_API_BASE,
  SESSION_COOKIE_NAME,
  getFacebookSession,
  isAllowedRequestOrigin,
  removeActivePageAutoResponder,
} from '@/lib/oauth';

const disconnectSchema = z.object({
  pageId: z.string().trim().min(1).max(80),
});

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getFacebookSession(sessionId);
  if (!session) {
    return NextResponse.json({ error: 'No active Facebook session.' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = disconnectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid page ID.' }, { status: 400 });
  }

  const page = session.pages.find((p) => p.id === parsed.data.pageId);
  if (page) {
    try {
      await fetch(`${GRAPH_API_BASE}/${encodeURIComponent(page.id)}/subscribed_apps`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${page.accessToken}` },
      });
    } catch {
      // Best-effort unsubscribe
    }
    page.subscribed = false;
  }

  removeActivePageAutoResponder(parsed.data.pageId);

  return NextResponse.json({ ok: true });
}
