import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '@discord-rpc/database';

export const connectionsRouter = Router();

interface OAuthProviderConfig {
  id: string;
  name: string;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  userUrl: string;
  revokeUrl?: string;
  scopes: string[];
}

function cleanEnv(val: string | undefined): string {
  return (val || '').replace(/[\r\n]/g, '').trim();
}

function getApiBaseUrl(req: any): string {
  const envUrl = cleanEnv(process.env.API_PUBLIC_URL);
  if (envUrl) return envUrl.replace(/\/$/, '');
  if (process.env.NODE_ENV === 'production') {
    return 'https://pixelgg-api.onrender.com';
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3001';
  return `${proto}://${host}`;
}

function getFrontendUrl(): string {
  const envUrl = cleanEnv(process.env.FRONTEND_URL);
  if (envUrl) return envUrl.replace(/\/$/, '');
  return process.env.NODE_ENV === 'production'
    ? 'https://pixalgg1.vercel.app'
    : 'http://localhost:3000';
}

function getOAuthProviders(): Record<string, OAuthProviderConfig> {
  return {
    discord: {
      id: 'discord',
      name: 'Discord',
      clientId: cleanEnv(process.env.DISCORD_CLIENT_ID),
      clientSecret: cleanEnv(process.env.DISCORD_CLIENT_SECRET),
      authorizeUrl: 'https://discord.com/api/oauth2/authorize',
      tokenUrl: 'https://discord.com/api/oauth2/token',
      userUrl: 'https://discord.com/api/users/@me',
      revokeUrl: 'https://discord.com/api/oauth2/token/revoke',
      scopes: ['identify'],
    },
    spotify: {
      id: 'spotify',
      name: 'Spotify',
      clientId: cleanEnv(process.env.SPOTIFY_CLIENT_ID),
      clientSecret: cleanEnv(process.env.SPOTIFY_CLIENT_SECRET),
      authorizeUrl: 'https://accounts.spotify.com/authorize',
      tokenUrl: 'https://accounts.spotify.com/api/token',
      userUrl: 'https://api.spotify.com/v1/me',
      scopes: ['user-read-private'],
    },
    twitch: {
      id: 'twitch',
      name: 'Twitch',
      clientId: cleanEnv(process.env.TWITCH_CLIENT_ID),
      clientSecret: cleanEnv(process.env.TWITCH_CLIENT_SECRET),
      authorizeUrl: 'https://id.twitch.tv/oauth2/authorize',
      tokenUrl: 'https://id.twitch.tv/oauth2/token',
      userUrl: 'https://api.twitch.tv/helix/users',
      revokeUrl: 'https://id.twitch.tv/oauth2/revoke',
      scopes: [],
    },
    github: {
      id: 'github',
      name: 'GitHub',
      clientId: cleanEnv(process.env.GITHUB_CLIENT_ID),
      clientSecret: cleanEnv(process.env.GITHUB_CLIENT_SECRET),
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      userUrl: 'https://api.github.com/user',
      scopes: ['read:user'],
    },
  };
}

function getStateSecret(): string {
  return (
    cleanEnv(process.env.SESSION_SECRET) ||
    cleanEnv(process.env.DISCORD_CLIENT_SECRET) ||
    'pixelgg-connections-dev-secret'
  );
}

function signOAuthState(payload: { userId: string; provider: string; exp: number; nonce: string }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getStateSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(
  stateStr: string
): { userId: string; provider: string; exp: number; nonce: string } | null {
  if (!stateStr || !stateStr.includes('.')) return null;
  const [encoded, sig] = stateStr.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getStateSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.userId !== 'string' || typeof parsed.provider !== 'string') {
      return null;
    }
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function resolveAuthenticatedUser(req: any): Promise<any | null> {
  if (req.user) return req.user;
  const sessionUserId = (req.session as any)?.userId || (req.session as any)?.passport?.user;
  if (sessionUserId) {
    const u = await prisma.user.findUnique({ where: { id: sessionUserId } });
    if (u) return u;
  }
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : '';
  const token = bearerToken || queryToken || (req.cookies as any)?.pixel_token;
  if (token) {
    const u = await prisma.user.findUnique({ where: { appToken: token } });
    if (u) return u;
  }
  return null;
}

const requireAuth = async (req: any, res: any, next: any) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }
};

const PRESENCE_SUPPORTED_PROVIDERS = new Set(['discord', 'spotify', 'twitch']);

export function sanitizeConnectedAccountForClient(acc: any) {
  let metadata: Record<string, any> = {};
  try {
    metadata = acc.metadataJson ? JSON.parse(acc.metadataJson) : {};
  } catch {
    metadata = {};
  }
  const supportsPresenceSharing =
    acc.connectionType === 'OAUTH' &&
    PRESENCE_SUPPORTED_PROVIDERS.has(String(acc.provider || '').toLowerCase());
  const sharePresence = supportsPresenceSharing ? metadata.sharePresence !== false : false;

  return {
    id: acc.id,
    provider: acc.provider,
    connectionType: acc.connectionType, // "OAUTH" | "CUSTOM_URL"
    providerAccountId: acc.providerAccountId || null,
    username: acc.username,
    displayName: acc.displayName || null,
    profileUrl: acc.profileUrl || null,
    avatarUrl: acc.avatarUrl || null,
    displayOnProfile: Boolean(acc.displayOnProfile),
    supportsPresenceSharing,
    sharePresence,
    metadata,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

// GET /api/connections — List user's connected accounts & provider OAuth availability
connectionsRouter.get('/', requireAuth, async (req: any, res) => {
  try {
    const accounts = await prisma.connectedAccount.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
    });
    const providers = Object.values(getOAuthProviders()).map((p) => ({
      id: p.id,
      name: p.name,
      oauthAvailable: Boolean(p.clientId && p.clientSecret),
    }));
    res.json({
      accounts: accounts.map(sanitizeConnectedAccountForClient),
      providers,
    });
  } catch (err) {
    console.error('[Connections List Error]:', err);
    res.status(500).json({ error: 'Failed to load connected accounts' });
  }
});

function getProviderRedirectUri(req: any, providerId: string): string {
  if (providerId === 'discord') {
    const envDiscordCb = cleanEnv(process.env.DISCORD_CALLBACK_URL);
    if (envDiscordCb) return envDiscordCb;
    return `${getApiBaseUrl(req)}/auth/discord/callback`;
  }
  return `${getApiBaseUrl(req)}/api/connections/oauth/${providerId}/callback`;
}

// GET /api/connections/oauth/:provider — Start official OAuth authorization
connectionsRouter.get('/oauth/:provider', requireAuth, async (req: any, res) => {
  const providerId = String(req.params.provider || '').toLowerCase();
  const provider = getOAuthProviders()[providerId];
  if (!provider) {
    return res.status(404).json({ error: 'Unsupported OAuth provider.' });
  }
  if (!provider.clientId || !provider.clientSecret) {
    return res.status(501).json({
      error: `${provider.name} OAuth is not configured on this server. You can add a Custom URL instead.`,
    });
  }

  const state = signOAuthState({
    userId: req.user.id,
    provider: provider.id,
    exp: Date.now() + 10 * 60 * 1000,
    nonce: crypto.randomBytes(12).toString('hex'),
  });
  const redirectUri = getProviderRedirectUri(req, provider.id);
  const params = new URLSearchParams({
    client_id: provider.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
  });
  if (provider.scopes.length > 0) {
    params.set('scope', provider.scopes.join(' '));
  }
  res.redirect(`${provider.authorizeUrl}?${params.toString()}`);
});

export async function handleOAuthCallback(req: any, res: any, providerOverride?: string) {
  const frontendUrl = getFrontendUrl();
  const providerId = String(providerOverride || req.params.provider || '').toLowerCase();
  const provider = getOAuthProviders()[providerId];
  if (!provider || !provider.clientId || !provider.clientSecret) {
    return res.redirect(`${frontendUrl}/links?connectionError=unsupported_provider`);
  }

  if (req.query.error) {
    return res.redirect(
      `${frontendUrl}/links?connectionError=${encodeURIComponent(String(req.query.error))}`
    );
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const stateStr = typeof req.query.state === 'string' ? req.query.state : '';
  const state = verifyOAuthState(stateStr);
  if (!code || !state || state.provider !== provider.id) {
    return res.redirect(`${frontendUrl}/links?connectionError=invalid_state`);
  }

  try {
    const redirectUri = getProviderRedirectUri(req, provider.id);
    const body = new URLSearchParams({
      client_id: provider.clientId,
      client_secret: provider.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });

    const tokenRes = await fetch(provider.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });
    if (!tokenRes.ok) {
      return res.redirect(`${frontendUrl}/links?connectionError=token_exchange_failed`);
    }
    const tokenJson: any = await tokenRes.json();
    const accessToken = tokenJson.access_token;
    if (!accessToken) {
      return res.redirect(`${frontendUrl}/links?connectionError=missing_access_token`);
    }

    const userHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };
    if (provider.id === 'twitch') {
      userHeaders['Client-Id'] = provider.clientId;
    }
    if (provider.id === 'github') {
      userHeaders['User-Agent'] = 'PixelGG-Platform';
    }

    const profileRes = await fetch(provider.userUrl, { headers: userHeaders });
    if (!profileRes.ok) {
      return res.redirect(`${frontendUrl}/links?connectionError=profile_fetch_failed`);
    }
    const profileJson: any = await profileRes.json();

    let providerAccountId = '';
    let username = '';
    let displayName: string | null = null;
    let profileUrl: string | null = null;
    let avatarUrl: string | null = null;

    if (provider.id === 'discord') {
      providerAccountId = String(profileJson.id || '');
      username = String(profileJson.username || '');
      displayName = profileJson.global_name || null;
      profileUrl = providerAccountId ? `https://discord.com/users/${providerAccountId}` : null;
      avatarUrl =
        providerAccountId && profileJson.avatar
          ? `https://cdn.discordapp.com/avatars/${providerAccountId}/${profileJson.avatar}.png`
          : null;
    } else if (provider.id === 'spotify') {
      providerAccountId = String(profileJson.id || '');
      username = String(profileJson.display_name || profileJson.id || '');
      displayName = profileJson.display_name || null;
      profileUrl = profileJson.external_urls?.spotify || null;
      avatarUrl = profileJson.images?.[0]?.url || null;
    } else if (provider.id === 'twitch') {
      const u = profileJson.data?.[0] || {};
      providerAccountId = String(u.id || '');
      username = String(u.login || u.display_name || '');
      displayName = u.display_name || null;
      profileUrl = u.login ? `https://twitch.tv/${u.login}` : null;
      avatarUrl = u.profile_image_url || null;
    } else if (provider.id === 'github') {
      providerAccountId = String(profileJson.id || '');
      username = String(profileJson.login || '');
      displayName = profileJson.name || null;
      profileUrl = profileJson.html_url || null;
      avatarUrl = profileJson.avatar_url || null;
    }

    if (!providerAccountId || !username) {
      return res.redirect(`${frontendUrl}/account/rpc?connectionError=incomplete_profile`);
    }

    const expiresAt =
      typeof tokenJson.expires_in === 'number'
        ? new Date(Date.now() + tokenJson.expires_in * 1000)
        : null;

    await prisma.connectedAccount.upsert({
      where: {
        userId_provider_providerAccountId: {
          userId: state.userId,
          provider: provider.id,
          providerAccountId,
        },
      },
      update: {
        username,
        displayName,
        profileUrl,
        avatarUrl,
        accessToken,
        refreshToken: tokenJson.refresh_token || undefined,
        tokenExpiresAt: expiresAt,
        scopes: typeof tokenJson.scope === 'string' ? tokenJson.scope : provider.scopes.join(' '),
      },
      create: {
        userId: state.userId,
        provider: provider.id,
        connectionType: 'OAUTH',
        providerAccountId,
        username,
        displayName,
        profileUrl,
        avatarUrl,
        accessToken,
        refreshToken: tokenJson.refresh_token || null,
        tokenExpiresAt: expiresAt,
        scopes: typeof tokenJson.scope === 'string' ? tokenJson.scope : provider.scopes.join(' '),
        displayOnProfile: true,
      },
    });

    res.redirect(`${frontendUrl}/links?connected=${encodeURIComponent(provider.id)}`);
  } catch (err) {
    console.error(`[OAuth Connection Callback Error - ${provider.id}]:`, err);
    res.redirect(`${frontendUrl}/links?connectionError=server_error`);
  }
}

// GET /api/connections/oauth/:provider/callback — Handle OAuth callback & persist real account
connectionsRouter.get('/oauth/:provider/callback', (req: any, res: any) => {
  return handleOAuthCallback(req, res);
});

// POST /api/connections/custom — Add a manual Custom URL connection (clearly separated from OAuth)
connectionsRouter.post('/custom', requireAuth, async (req: any, res) => {
  try {
    const { provider, customPlatformName, username, profileUrl, displayOnProfile } = req.body || {};
    const cleanProvider =
      typeof provider === 'string' && provider.trim()
        ? provider.trim().toLowerCase().slice(0, 40)
        : 'globe';
    const cleanUrl = typeof profileUrl === 'string' ? profileUrl.trim().slice(0, 500) : '';
    if (!cleanUrl || !isSafeHttpUrl(cleanUrl)) {
      return res.status(400).json({ error: 'A valid http:// or https:// profile URL is required.' });
    }
    const cleanUsername =
      typeof username === 'string' && username.trim()
        ? username.trim().slice(0, 80)
        : cleanUrl.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 60);

    const metadata =
      typeof customPlatformName === 'string' && customPlatformName.trim()
        ? JSON.stringify({ customPlatformName: customPlatformName.trim().slice(0, 40) })
        : '{}';

    const created = await prisma.connectedAccount.create({
      data: {
        userId: req.user.id,
        provider: cleanProvider,
        connectionType: 'CUSTOM_URL',
        providerAccountId: `manual-${crypto.randomBytes(8).toString('hex')}`,
        username: cleanUsername,
        displayName:
          typeof customPlatformName === 'string' && customPlatformName.trim()
            ? customPlatformName.trim().slice(0, 40)
            : null,
        profileUrl: cleanUrl,
        displayOnProfile: displayOnProfile !== undefined ? Boolean(displayOnProfile) : true,
        metadataJson: metadata,
      },
    });

    res.json({ account: sanitizeConnectedAccountForClient(created) });
  } catch (err) {
    console.error('[Create Custom Connection Error]:', err);
    res.status(500).json({ error: 'Failed to add custom link' });
  }
});

// PATCH /api/connections/:id — Update displayOnProfile or supported settings independently
connectionsRouter.patch('/:id', requireAuth, async (req: any, res) => {
  try {
    const existing = await prisma.connectedAccount.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: 'Connected account not found' });
    }

    const updateData: any = {};
    if (typeof req.body?.displayOnProfile === 'boolean') {
      updateData.displayOnProfile = req.body.displayOnProfile;
    }

    const supportsPresenceSharing =
      existing.connectionType === 'OAUTH' &&
      PRESENCE_SUPPORTED_PROVIDERS.has(String(existing.provider || '').toLowerCase());
    if (typeof req.body?.sharePresence === 'boolean' && supportsPresenceSharing) {
      let existingMeta: Record<string, any> = {};
      try {
        existingMeta = existing.metadataJson ? JSON.parse(existing.metadataJson) : {};
      } catch {
        existingMeta = {};
      }
      updateData.metadataJson = JSON.stringify({
        ...existingMeta,
        sharePresence: req.body.sharePresence,
      });
    }

    if (Object.keys(updateData).length === 0) {
      return res.json({ account: sanitizeConnectedAccountForClient(existing) });
    }

    const updated = await prisma.connectedAccount.update({
      where: { id: existing.id },
      data: updateData,
    });

    res.json({ account: sanitizeConnectedAccountForClient(updated) });
  } catch (err) {
    console.error('[Update Connection Error]:', err);
    res.status(500).json({ error: 'Failed to update connected account' });
  }
});

// DELETE /api/connections/:id — Disconnect and revoke token if supported
connectionsRouter.delete('/:id', requireAuth, async (req: any, res) => {
  try {
    const existing = await prisma.connectedAccount.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: 'Connected account not found' });
    }

    // Attempt provider token revocation when supported
    if (existing.connectionType === 'OAUTH' && existing.accessToken) {
      const providerCfg = getOAuthProviders()[existing.provider];
      if (providerCfg?.revokeUrl && providerCfg.clientId && providerCfg.clientSecret) {
        try {
          const revokeBody = new URLSearchParams({
            client_id: providerCfg.clientId,
            client_secret: providerCfg.clientSecret,
            token: existing.accessToken,
          });
          await fetch(providerCfg.revokeUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: revokeBody.toString(),
          });
        } catch (revokeErr) {
          console.warn(`[OAuth Revoke Warning - ${existing.provider}]:`, revokeErr);
        }
      }
    }

    await prisma.connectedAccount.delete({ where: { id: existing.id } });
    res.json({ success: true, id: existing.id });
  } catch (err) {
    console.error('[Disconnect Account Error]:', err);
    res.status(500).json({ error: 'Failed to disconnect account' });
  }
});
