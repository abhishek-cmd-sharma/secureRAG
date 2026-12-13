import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import organizationRoutes from './routes/organization.routes.js';
import documentRoutes from './routes/document.routes.js';
import auditRoutes from './routes/audit.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import chatRoutes from './routes/chat.routes.js';
import agentRoutes from './routes/agent.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { getDatabaseStatus } from './config/db.js';
import { getJwtSecret, validateProductionSecurityConfig } from './config/security.js';
import { getEmbeddingStatus } from './services/embedding.service.js';
import { getVectorStoreStatus } from './services/vectorStore.service.js';
import { getGenerationStatus } from './services/gemini.service.js';

export function createApp() {
  validateProductionSecurityConfig();
  const app = express();

  // Trust first reverse proxy hop (Render, Railway, Nginx, Cloudflare) for accurate req.ip & rate limiting
  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  }));

  // Controlled CORS configuration with support for comma-separated origins and reverse-proxy same-origin requests
  const rawOrigins = process.env.CLIENT_ORIGIN || process.env.FRONTEND_URL || process.env.CORS_ORIGIN || 'http://localhost:5173';
  const configuredOrigins = rawOrigins.split(',').map(o => o.trim()).filter(Boolean);
  const capacitorOrigins = ['https://localhost', 'capacitor://localhost', 'http://localhost'];
  const devOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:80', 'http://localhost:5000', ...capacitorOrigins];
  const allowedOrigins = process.env.NODE_ENV === 'production'
    ? Array.from(new Set([...configuredOrigins, ...capacitorOrigins]))
    : Array.from(new Set([...configuredOrigins, ...devOrigins]));

  const isPrivateLanOrigin = (origin) =>
    /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(origin);

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g., curl, same-origin reverse proxy, native mobile)
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        // In non-production dev mode, allow localhost and private LAN IP origins for mobile testing
        if (process.env.NODE_ENV !== 'production' && isPrivateLanOrigin(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id']
    })
  );

  // Request ID tracing middleware
  app.use((req, res, next) => {
    req.id = req.headers['x-request-id'] || `req_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    res.setHeader('X-Request-Id', req.id);
    next();
  });

  // Derive a per-user/org rate-limit key from verified JWT when available, falling back to IP
  const getUserAwareRateLimitKey = (req) => {
    try {
      const token = req.cookies?.token ||
        (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : null);
      if (token) {
        const secret = getJwtSecret();
        const decoded = jwt.verify(token, secret);
        if (decoded?.id) {
          return `user:${decoded.organizationId || 'org'}:${decoded.id}`;
        }
      }
    } catch {
      // Invalid/expired token falls back to IP
    }
    return `ip:${req.ip}`;
  };

  const createRateLimitHandler = (prefixMessage) => (req, res, _next, options) => {
    const resetMs = req.rateLimit?.resetTime ? (new Date(req.rateLimit.resetTime).getTime() - Date.now()) : options.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil(resetMs / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfterSeconds,
      message: `${prefixMessage} Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'} before trying again.`
    });
  };

  // Targeted rate limiters
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20, // max 20 login/register attempts per 15 min
    standardHeaders: true,
    legacyHeaders: false,
    handler: createRateLimitHandler('Too many authentication attempts.')
  });

  const agentChatMax = parseInt(process.env.AGENT_RATE_LIMIT_MAX || '60', 10);
  const agentChatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: agentChatMax, // max 60 agent queries per minute per authenticated user
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserAwareRateLimitKey,
    handler: createRateLimitHandler("You're sending messages too quickly.")
  });

  const legacyChatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: agentChatMax, // max 60 legacy AI queries per minute per authenticated user
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserAwareRateLimitKey,
    handler: createRateLimitHandler("You're sending messages too quickly.")
  });

  const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50, // max 50 uploads per 15 min
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getUserAwareRateLimitKey,
    handler: createRateLimitHandler('Upload rate limit exceeded.')
  });

  // General API limit
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many requests from this IP. Please try again after 15 minutes.'
    }
  });
  app.use('/api', limiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  // Apply AI query rate limiters strictly to AI inference endpoints (not conversation history GETs)
  app.use('/api/agent/chat', agentChatLimiter);
  app.use('/api/chat/ask', legacyChatLimiter);
  app.use('/api/chat/summarize', legacyChatLimiter);
  app.use('/api/chat/compare', legacyChatLimiter);
  app.use('/api/chat/extract', legacyChatLimiter);
  app.use('/api/documents/upload', uploadLimiter);

  // Body and cookie parsing
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    const dbStatus = getDatabaseStatus();
    const embStatus = getEmbeddingStatus();
    const vectorStatus = getVectorStoreStatus();
    const geminiStatus = getGenerationStatus();

    // Overall status: healthy if DB is connected and embeddings/vector store are ready
    const isDegraded = 
      dbStatus.status === 'fallback_memory' || 
      dbStatus.mode === 'memory_dev' ||
      embStatus.mode === 'mock' || 
      vectorStatus.status === 'degraded' ||
      vectorStatus.status === 'error' ||
      dbStatus.status === 'disconnected';

    const ragReady = dbStatus.status !== 'disconnected' && embStatus.status !== 'error' && vectorStatus.status !== 'error';

    res.json({
      status: isDegraded ? 'degraded' : 'healthy',
      timestamp: new Date().toISOString(),
      service: 'SecureRAG AI Backend API',
      version: '2.0.0',
      uptime: process.uptime(),
      ragReady,
      subsystems: {
        database: dbStatus,
        embedding: embStatus,
        vectorStore: vectorStatus,
        gemini: geminiStatus
      }
    });
  });

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/organizations', organizationRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/audit-logs', auditRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/agent', agentRoutes);

  // 404 & Centralized Error Handlers
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
