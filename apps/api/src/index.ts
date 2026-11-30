import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../packages/database/prisma/.env') });
dotenv.config();

const requiredEnvironmentVariables = ['DATABASE_URL', 'DIRECT_URL', 'SESSION_SECRET'];
const missingEnvironmentVariables = requiredEnvironmentVariables.filter((key) => !process.env[key]?.trim());
if (missingEnvironmentVariables.length > 0) {
  throw new Error(`Missing required environment variables: ${missingEnvironmentVariables.join(', ')}`);
}
if (process.env.NODE_ENV === 'production' && !process.env.FRONTEND_URL?.trim()) {
  throw new Error('Missing required environment variable: FRONTEND_URL');
}

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import session from 'express-session';
import passport from 'passport';
import { PrismaSessionStore } from '@quixo3/prisma-session-store';
import { prisma } from '@discord-rpc/database';
import { globalApiLimiter, authRateLimiter, uploadRateLimiter, viewRateLimiter } from './rateLimiter';
export { globalApiLimiter, authRateLimiter, uploadRateLimiter, viewRateLimiter };
import { presenceManager } from './services/presenceManager';
import { startHistoryRetentionScheduler } from './services/profileHistoryService';
import { authRouter } from './auth';
import { profileRouter } from './routes/profile';
import { rpcRouter } from './routes/rpc';
import { adminRouter } from './routes/admin';
import { guildRouter } from './routes/guild';
import { accountRouter } from './routes/account';
import { leaderboardRouter } from './routes/leaderboard';
import { platformRouter } from './routes/platform';
import { connectionsRouter } from './routes/connections';
import { inventoryRouter } from './routes/inventory';

import { Server } from 'socket.io';
import http from 'http';
import { startBot, stopBot, getBotStatus, botEvents } from 'bot';
import { rpcSyncHub } from './services/rpcSyncHub';
import { liveViewerManager } from './services/liveViewerManager';

const app = express();
const server = http.createServer(app);
export const io = new Server(server, {
  cors: {
    origin: '*',
  }
});
rpcSyncHub.initialize(io);

io.on('connection', (socket) => {
  // Public profile client subscribes to real-time Discord presence updates
  socket.on('subscribe_profile', async (payload: { username?: string; discordId?: string }) => {
    if (payload?.username) {
      const cleanUsername = payload.username.trim().toLowerCase();
      const room = `profile:${cleanUsername}`;
      socket.join(room);
      socket.emit('live_viewer_count', {
        username: cleanUsername,
        viewerCount: liveViewerManager.getViewerCount(cleanUsername),
      });

      // Immediately send current live presence upon subscription
      try {
        const user = await presenceManager.findUserByUsername(payload.username);
        if (user) {
          const currentPresence = await presenceManager.getLivePresenceForUser(user);
          socket.emit('presence_sync', currentPresence);
          socket.emit('account_status_sync', {
            type: 'account_status_sync',
            username: user.username,
            accountStatus: currentPresence.accountStatus || currentPresence.status || 'offline',
            updatedAt: currentPresence.updatedAt,
          });
        }
      } catch (err) {
        console.error('[Socket Presence Sync Error]:', err);
      }
    }
    if (payload?.discordId) {
      socket.join(`profile:discord:${payload.discordId.trim()}`);
    }
  });

  socket.on('join_live_viewer', (payload: { username?: string; viewerKey?: string }) => {
    const cleanUsername = payload?.username?.trim().toLowerCase();
    if (!cleanUsername) return;
    socket.join(`profile:${cleanUsername}`);
    const viewerCount = liveViewerManager.joinViewer(
      cleanUsername,
      payload?.viewerKey || socket.id,
      socket.id
    );
    io.to(`profile:${cleanUsername}`).emit('live_viewer_count', {
      username: cleanUsername,
      viewerCount,
    });
  });

  socket.on('leave_live_viewer', (payload: { username?: string }) => {
    const cleanUsername = payload?.username?.trim().toLowerCase();
    if (!cleanUsername) return;
    const viewerCount = liveViewerManager.leaveViewer(cleanUsername, socket.id);
    io.to(`profile:${cleanUsername}`).emit('live_viewer_count', {
      username: cleanUsername,
      viewerCount,
    });
  });

  socket.on('unsubscribe_profile', (payload: { username?: string; discordId?: string }) => {
    if (payload?.username) {
      const cleanUsername = payload.username.trim().toLowerCase();
      socket.leave(`profile:${cleanUsername}`);
      const viewerCount = liveViewerManager.leaveViewer(cleanUsername, socket.id);
      io.to(`profile:${cleanUsername}`).emit('live_viewer_count', {
        username: cleanUsername,
        viewerCount,
      });
    }
    if (payload?.discordId) {
      socket.leave(`profile:discord:${payload.discordId.trim()}`);
    }
  });

  socket.on('disconnect', () => {
    const updates = liveViewerManager.disconnectSocket(socket.id);
    for (const update of updates) {
      io.to(`profile:${update.username}`).emit('live_viewer_count', update);
    }
  });

  // Direct live presence push from desktop app, Vencord plugin, or client
  socket.on('presence_push', async (payload) => {
    if (!payload || !payload.token) return;
    try {
      const user = await prisma.user.findUnique({ where: { appToken: payload.token } });
      if (!user) return;

      const updated = presenceManager.updatePresence({
        username: user.username,
        userId: user.id,
        discordId: user.discordId,
        status: payload.status || 'online',
        hasActivity: Boolean(payload.activity),
        activity: payload.activity || null,
        source: 'client',
        timestamp: payload.timestamp,
        sequence: payload.sequence,
      });

      socket.emit('presence_ack', { success: true, sequence: updated.sequence });
    } catch (err) {
      console.error('[Socket Presence Push Error]:', err);
    }
  });
});

// Bridge Discord Gateway Presence Updates into Central PresenceManager
botEvents.on('presenceUpdate', async (oldPresence: any, newPresence: any) => {
  try {
    if (!newPresence || !newPresence.userId) return;
    await presenceManager.setPresenceFromDiscord(newPresence.userId, {
      status: newPresence.status || 'offline',
      activities: newPresence.activities || [],
    });
  } catch (err) {
    console.error('[Bot Gateway Presence Forward Error]:', err);
  }
});

const PORT = process.env.PORT || 3001;

app.set('trust proxy', 1);

// Standard HTTP Security Headers via Helmet
app.use(
  helmet({
    contentSecurityPolicy: false, // Preserves client-rendered rich studio styles & Next.js rewrites
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'sameorigin' },
    dnsPrefetchControl: { allow: false },
    hsts:
      process.env.NODE_ENV === 'production'
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// Explicit Origin Whitelist for CORS
const allowedOrigins = [
  'https://pixlpresence1-web.vercel.app',
  'https://pixel.gg',
  'https://www.pixel.gg',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
];
if (process.env.FRONTEND_URL) {
  try {
    const parsed = new URL(process.env.FRONTEND_URL);
    if (!allowedOrigins.includes(parsed.origin)) {
      allowedOrigins.push(parsed.origin);
    }
  } catch (_) {}
}

const isOriginAllowed = (origin: string | undefined): boolean => {
  if (!origin || origin === 'null') return true; // Non-browser tools, curl, CLI, electron file://
  if (allowedOrigins.includes(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)?pixel\.gg$/.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)?vercel\.app$/.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)?discord\.com$/.test(origin)) return true;
  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      // Do not throw an unhandled 500 Error; simply deny CORS header
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Cookie', 'X-App-Token', 'X-Api-Token', 'Cache-Control', 'Pragma'],
    exposedHeaders: ['Set-Cookie', 'Retry-After'],
  })
);

const uploadsDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
const rpcUploadsDir = path.join(uploadsDir, 'rpc');
if (!fs.existsSync(rpcUploadsDir)) fs.mkdirSync(rpcUploadsDir, { recursive: true });

// Hardened Static File Serving for Uploads (Accessible to Discord Media Proxy & Web Client)
app.use(
  '/uploads',
  (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  express.static(uploadsDir, {
    dotfiles: 'ignore',
    maxAge: '7d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    },
  })
);

// Fallback: If uploaded asset file was erased on ephemeral hosting restart, restore from PostgreSQL
app.use('/uploads/rpc/:fileName', async (req, res, next) => {
  try {
    const fileName = req.params.fileName;
    if (!fileName) return next();

    const asset = await prisma.uploadedAsset.findFirst({
      where: {
        OR: [
          { originalUrl: { contains: fileName } },
          { processedUrl: { contains: fileName } },
          { storageKey: { contains: fileName } },
          { fileName: fileName }
        ],
        data: { not: null }
      },
      select: {
        id: true,
        mimeType: true,
        fileSize: true,
      },
      orderBy: { createdAt: 'desc' }
    });

    if (asset) {
      const diskPath = path.join(rpcUploadsDir, path.basename(fileName));
      const tmpPath = `${diskPath}.${Date.now()}.tmp`;
      const lenRows = await prisma.$queryRaw<Array<{ len: number }>>`
        SELECT OCTET_LENGTH("data")::int AS len FROM "UploadedAsset" WHERE "id" = ${asset.id}
      `;
      const total = lenRows?.[0]?.len || 0;

      if (total > 0) {
        const CHUNK_SIZE = 4 * 1024 * 1024;
        const fd = await fs.promises.open(tmpPath, 'w');
        try {
        for (let offset = 0; offset < total; offset += CHUNK_SIZE) {
          const len = Math.min(CHUNK_SIZE, total - offset);
          const rows = await prisma.$queryRaw<Array<{ chunk: Buffer }>>`
            SELECT SUBSTRING("data" FROM ${offset + 1}::int FOR ${len}::int) AS chunk FROM "UploadedAsset" WHERE "id" = ${asset.id}
          `;
          const chunk = rows?.[0]?.chunk;
          if (chunk && chunk.length > 0) {
            await fd.write(chunk);
          }
        }
        } finally {
          await fd.close();
        }
        await fs.promises.rename(tmpPath, diskPath);

        res.setHeader('Content-Type', asset.mimeType || 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.sendFile(diskPath);
      }
    }
  } catch (err) {
    console.warn('[Uploads Database Fallback Error]:', err);
  }
  next();
});

app.use(express.json({ limit: '36mb' }));
app.use(express.urlencoded({ extended: true, limit: '36mb' }));
app.use('/api', globalApiLimiter);

// Setup Session Store with Prisma
app.use(
  session({
    cookie: {
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    },
    secret: process.env.SESSION_SECRET!,
    resave: false,
    saveUninitialized: false,
    store: new PrismaSessionStore(
      prisma,
      {
        checkPeriod: 2 * 60 * 1000,  // ms
        dbRecordIdIsSessionId: true,
        dbRecordIdFunction: undefined,
      }
    )
  })
);

app.use(passport.initialize());
app.use(passport.session());

app.use(['/auth', '/api/auth'], authRouter);
app.use('/api/profile', profileRouter);
app.use('/api/rpc', rpcRouter);
app.use('/api/admin', adminRouter);
app.use('/api/guild', guildRouter);
app.use('/api/account', accountRouter);
app.use('/api/leaderboard', leaderboardRouter);
app.use('/api/platform', platformRouter);
app.use('/api/connections', connectionsRouter);
app.use('/api/inventory', inventoryRouter);

app.get('/', (req: express.Request, res: express.Response) => {
  res.json({ message: 'Discord RPC Platform API is running.' });
});

app.get(['/health', '/api/health'], (req: express.Request, res: express.Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'pixelgg-api',
    uptime: process.uptime(),
    bot: getBotStatus(),
  });
});

// Global Express Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[Unhandled Server Error]:', err);
  if (res.headersSent) {
    return next(err);
  }

  if (req.path.includes('/auth/discord/callback') || req.path.startsWith('/auth/')) {
    const frontend = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://pixlpresence1-web.vercel.app' : 'http://localhost:3000');
    return res.redirect(`${frontend}/?error=${encodeURIComponent(err.message || 'Authentication error')}`);
  }

  const statusCode = err.type === 'entity.too.large' ? 413 : (err.status || err.statusCode || 500);
  const errorMessage =
    statusCode === 413
      ? 'Uploaded payload exceeds the maximum server limit.'
      : err.message || 'Internal Server Error';

  res.status(statusCode).json({
    error: errorMessage,
    ...(process.env.NODE_ENV !== 'production' ? { stack: err.stack } : {})
  });
});

server.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`[PixelGG Backend] Central API & Discord Bot listening on http://0.0.0.0:${PORT}`);

  // Start automatic 7-day profile history retention cleanup
  startHistoryRetentionScheduler();

  // Automatically start Discord Bot companion if DISCORD_BOT_TOKEN is present
  startBot().catch((err) => {
    console.error('[PixelGG Backend] Discord Bot failed to initialize:', err);
  });
});

// Process lifecycle management and graceful shutdown
let isShuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[PixelGG Backend] Received ${signal}. Starting graceful shutdown...`);

  // 1. Close HTTP server
  server.close(() => {
    console.log('[PixelGG Backend] HTTP server closed.');
  });

  // 2. Close Socket.IO
  try {
    io.close();
    console.log('[PixelGG Backend] Socket.IO server closed.');
  } catch (err) {
    console.error('[PixelGG Backend] Error closing Socket.IO:', err);
  }

  // 3. Gracefully stop Discord Bot
  try {
    await stopBot();
    console.log('[PixelGG Backend] Discord Bot disconnected.');
  } catch (err) {
    console.error('[PixelGG Backend] Error stopping Discord Bot:', err);
  }

  // 4. Disconnect database connection pool
  try {
    await prisma.$disconnect();
    console.log('[PixelGG Backend] Database connections disconnected.');
  } catch (err) {
    console.error('[PixelGG Backend] Error disconnecting database:', err);
  }

  console.log('[PixelGG Backend] Graceful shutdown complete. Exiting.');
  process.exit(0);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('[PixelGG Backend Unhandled Rejection]:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[PixelGG Backend Uncaught Exception]:', err);
});
