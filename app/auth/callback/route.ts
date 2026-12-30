import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  GRAPH_API_BASE,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  getFacebookAppId,
  getFacebookAppSecret,
  getRedirectUri,
  renderOAuthCallbackHtml,
  saveFacebookSession,
  type ServerFacebookPage,
} from '@/lib/oauth';

interface GraphAccountItem {
  id: string;
  name: string;
  category?: string;
  link?: string;
  access_token?: string;
  tasks?: string[];
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code') ?? undefined;
  const state = request.nextUrl.searchParams.get('state') ?? undefined;
  const error =
    request.nextUrl.searchParams.get('error_description') ??
    request.nextUrl.searchParams.get('error') ??
    undefined;
  const stateNonce = request.cookies.get(STATE_COOKIE_NAME)?.value;

  const clearStateCookie = (resp: NextResponse) => {
    resp.cookies.set(STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 0,
    });
    return resp;
  };

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    return clearStateCookie(
      new NextResponse(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state.'), {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
  }

  const appId = getFacebookAppId();
  const appSecret = getFacebookAppSecret();
  if (!appId || !appSecret) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(false, 'Facebook App credentials are missing on the server.'),
        { status: 500, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      ),
    );
  }

  try {
    // 1. Exchange authorization code for short-lived user access token
    const tokenParams = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: getRedirectUri('/auth/callback'),
      code,
    });
    const tokenRes = await fetch(`${GRAPH_API_BASE}/oauth/access_token?${tokenParams.toString()}`, {
      method: 'GET',
      cache: 'no-store',
    });
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error?.message || 'Could not exchange Facebook authorization code.');
    }

    let userAccessToken = tokenJson.access_token;

    // 2. Exchange for long-lived user token (best-effort)
    const longLivedParams = new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: userAccessToken,
    });
    const longLivedRes = await fetch(
      `${GRAPH_API_BASE}/oauth/access_token?${longLivedParams.toString()}`,
      { method: 'GET', cache: 'no-store' },
    );
    const longLivedJson = (await longLivedRes.json().catch(() => ({}))) as {
      access_token?: string;
    };
    if (longLivedRes.ok && longLivedJson.access_token) {
      userAccessToken = longLivedJson.access_token;
    }

    // 3. Fetch Facebook user profile name
    const meRes = await fetch(`${GRAPH_API_BASE}/me?fields=id,name`, {
      headers: { Authorization: `Bearer ${userAccessToken}` },
      cache: 'no-store',
    });
    const meJson = (await meRes.json().catch(() => ({}))) as { name?: string };
    const facebookUserName = meJson.name || 'Facebook Account';

    // 4. Fetch managed Facebook Pages & Page Access Tokens (kept strictly server-side!)
    const accountsRes = await fetch(
      `${GRAPH_API_BASE}/me/accounts?fields=id,name,category,link,access_token,tasks`,
      {
        headers: { Authorization: `Bearer ${userAccessToken}` },
        cache: 'no-store',
      },
    );
    const accountsJson = (await accountsRes.json().catch(() => ({}))) as {
      data?: GraphAccountItem[];
      error?: { message?: string };
    };
    if (!accountsRes.ok) {
      throw new Error(accountsJson.error?.message || 'Could not load your managed Facebook Pages.');
    }

    const pages: ServerFacebookPage[] = (accountsJson.data ?? [])
      .filter((item) => Boolean(item.id && item.name && item.access_token))
      .map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category || 'Facebook Page',
        link: item.link || `https://www.facebook.com/${item.id}`,
        accessToken: item.access_token as string,
        tasks: Array.isArray(item.tasks) ? item.tasks : [],
        subscribed: false,
      }));

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveFacebookSession(sessionId, {
      facebookUserName,
      userAccessToken,
      pages,
    });

    const response = new NextResponse(renderOAuthCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return clearStateCookie(response);
  } catch (err) {
    console.error('Facebook OAuth callback error:', err);
    const msg = err instanceof Error ? err.message : 'Facebook token exchange failed.';
    return clearStateCookie(
      new NextResponse(renderOAuthCallbackHtml(false, msg), {
        status: 500,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
  }
}
