import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  getActivePageAutoResponder,
  getFacebookAppConfigStatus,
  getFacebookSession,
  getRedirectUri,
  getWebhookUrl,
} from '@/lib/oauth';

export async function GET(request: NextRequest) {
  const configStatus = getFacebookAppConfigStatus();
  const redirectUri = getRedirectUri('/auth/callback');
  const webhookUrl = getWebhookUrl();
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getFacebookSession(sessionId);

  if (!session) {
    return NextResponse.json({
      configured: configStatus.configured,
      configCode: configStatus.code,
      configError: configStatus.error,
      appIdHint: configStatus.appIdHint,
      autoFixedNote: configStatus.autoFixedNote,
      connected: false,
      redirectUri,
      webhookUrl,
      facebookUserName: null,
      pages: [],
    });
  }

  return NextResponse.json({
    configured: configStatus.configured,
    configCode: configStatus.code,
    configError: configStatus.error,
    appIdHint: configStatus.appIdHint,
    autoFixedNote: configStatus.autoFixedNote,
    connected: true,
    redirectUri,
    webhookUrl,
    facebookUserName: session.facebookUserName,
    pages: session.pages.map((p) => {
      const active = getActivePageAutoResponder(p.id);
      return {
        id: p.id,
        name: p.name,
        category: p.category,
        link: p.link,
        subscribed: Boolean(active || p.subscribed),
        autoReplyEnabled: active?.autoReplyEnabled ?? false,
        syncedProductCount: active?.products.length ?? 0,
      };
    }),
  });
}
