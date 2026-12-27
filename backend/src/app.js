import cors from 'cors';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { config as defaultConfig } from './config/env.js';
import { createGeminiService } from './services/geminiService.js';
import { createChatRoutes } from './routes/chatRoutes.js';
import { createConversationRoutes } from './routes/conversationRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createGuestOwnerMiddleware } from './middleware/guestOwner.js';
import { createConversationService } from './services/conversationService.js';

export function createApp(options = {}) {
  const appConfig = options.appConfig ?? defaultConfig;
  const geminiService = options.geminiService
    ?? createGeminiService({ apiKey: appConfig.apiKey, model: appConfig.model });
  const conversationRepository = options.conversationRepository;
  if (!conversationRepository) {
    throw new TypeError('A configured conversation repository is required.');
  }
  const conversationService = options.conversationService ?? createConversationService(conversationRepository);
  const databaseHealthCheck = options.databaseHealthCheck
    ?? ((ownerId) => conversationRepository.healthCheck(ownerId));
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cookieParser(appConfig.sessionSecret ?? 'nova-local-development-cookie-signing-secret'));
  app.use(cors({
    origin(origin, callback) {
      if (!origin || appConfig.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    credentials: true,
    optionsSuccessStatus: 204,
  }));
  app.use(express.json({ limit: '128kb', strict: true }));
  app.use('/api', createGuestOwnerMiddleware({ secureCookie: appConfig.nodeEnv === 'production' }));

  app.get('/api/health', async (req, res, next) => {
    try {
      await databaseHealthCheck(res.locals.ownerId);
      res.json({
        status: 'ok',
        model: appConfig.model,
        geminiConfigured: Boolean(appConfig.apiKey),
        databaseMode: conversationRepository.mode,
        databaseStatus: 'connected',
      });
    } catch (error) {
      next(error);
    }
  });

  const chatLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many chat requests. Please wait a minute and try again.' },
      });
    },
  });

  const historyLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many history requests. Please wait a moment and try again.' },
      });
    },
  });

  app.use('/api/chat', chatLimiter, createChatRoutes({
    geminiService,
    conversationService,
    config: appConfig,
  }));
  app.use('/api/conversations', historyLimiter, createConversationRoutes(conversationService));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
