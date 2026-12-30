import { NextResponse } from 'next/server';
import {
  FACEBOOK_OAUTH_SCOPES,
  GRAPH_API_VERSION,
  STATE_COOKIE_NAME,
  createOAuthState,
  getFacebookAppConfigStatus,
  getFacebookAppId,
  getRedirectUri,
  getWebhookUrl,
} from '@/lib/oauth';

export async function GET() {
  const redirectUri = getRedirectUri('/auth/callback');
  const webhookUrl = getWebhookUrl();
  const configStatus = getFacebookAppConfigStatus();

  if (!configStatus.configured) {
    return NextResponse.json(
      {
        configured: false,
        configCode: configStatus.code,
        appIdHint: configStatus.appIdHint,
        autoFixedNote: configStatus.autoFixedNote,
        redirectUri,
        webhookUrl,
        error: configStatus.error,
      },
      { status: 200 },
    );
  }

  const appId = getFacebookAppId();
  const { state, nonce } = createOAuthState();

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: FACEBOOK_OAUTH_SCOPES,
    state,
    auth_type: 'rerequest',
  });

  const url = `https://www.facebook.com/${GRAPH_API_VERSION}/dialog/oauth?${params.toString()}`;

  const response = NextResponse.json({
    configured: true,
    configCode: 'ok',
    url,
    redirectUri,
    webhookUrl,
  });

  response.cookies.set(STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
