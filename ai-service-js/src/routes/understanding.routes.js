import { Router } from 'express';
import {
  ApproveBriefRequestSchema,
  GenerateBriefRequestSchema,
  SendMessageRequestSchema,
  StartSessionRequestSchema,
} from '../agents/projectUnderstanding/schemas.js';
import { BadRequestError } from '../core/errors.js';

function parseBody(schema, body) {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    const details = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
      .join('; ');
    throw new BadRequestError(`Validation failed: ${details}`);
  }
  return parsed.data;
}

export function createUnderstandingRouter(getAgent) {
  const router = Router();

  router.post('/sessions', async (req, res, next) => {
    try {
      const payload = parseBody(StartSessionRequestSchema, req.body);
      const result = await getAgent().startSession(payload);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/sessions/:sessionId', (req, res, next) => {
    try {
      res.json(getAgent().getSession(req.params.sessionId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/sessions/:sessionId/message', async (req, res, next) => {
    try {
      const payload = parseBody(SendMessageRequestSchema, req.body);
      const result = await getAgent().handleMessage(req.params.sessionId, payload);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/sessions/:sessionId/generate-brief', async (req, res, next) => {
    try {
      const payload = parseBody(GenerateBriefRequestSchema, req.body);
      const result = await getAgent().generateBrief(req.params.sessionId, payload);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/sessions/:sessionId/approve', (req, res, next) => {
    try {
      const payload = parseBody(ApproveBriefRequestSchema, req.body);
      res.json(getAgent().approveBrief(req.params.sessionId, payload));
    } catch (err) {
      next(err);
    }
  });

  router.get('/sessions/:sessionId/approved-brief', (req, res, next) => {
    try {
      res.json(getAgent().getApprovedBrief(req.params.sessionId));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
