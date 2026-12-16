import { Router } from 'express';
import { VerifyMilestoneRequestSchema } from '../agents/githubVerification/schemas.js';
import { BadRequestError } from '../core/errors.js';

export function createVerificationRouter(getAgent) {
  const router = Router();

  router.post('/milestones', async (req, res, next) => {
    try {
      const parsed = VerifyMilestoneRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const details = parsed.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
          .join('; ');
        throw new BadRequestError(`Validation failed: ${details}`);
      }
      const report = await getAgent().verifyMilestone(parsed.data);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/:reportId', (req, res, next) => {
    try {
      res.json(getAgent().getReport(req.params.reportId));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
