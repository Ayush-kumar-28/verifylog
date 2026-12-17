import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import profileRoutes from './routes/profile.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import ideasRoutes from './routes/ideas.routes.js';
import matchingRoutes from './routes/matching.routes.js';
import chatRoutes from './routes/chat.routes.js';
import contractsRoutes from './routes/contracts.routes.js';
import financialsRoutes from './routes/financials.routes.js';
import milestonesRoutes from './routes/milestones.routes.js';
import reviewsRoutes from './routes/reviews.routes.js';
import disputesRoutes from './routes/disputes.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'verifiedlog-backend',
      phase: '7-disputes-cancellations-and-refunds',
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/profiles', profileRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/ideas', ideasRoutes);
  app.use('/api/matching', matchingRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/contracts', contractsRoutes);
  app.use('/api/milestones', milestonesRoutes);
  app.use('/api/financials', financialsRoutes);
  app.use('/api/reviews', reviewsRoutes);
  app.use('/api/disputes', disputesRoutes);
  app.use('/api/uploads', uploadsRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });

  app.use((err, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err?.status === 'number'
        ? err.status
        : typeof err?.statusCode === 'number'
          ? err.statusCode
          : 500;
    if (status >= 500) {
      console.error('[API Error]', err);
      res.status(500).json({ error: 'Internal server error' });
      return;
    }
    res.status(status).json({ error: err?.message || 'Bad request' });
  });

  return app;
}
