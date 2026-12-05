import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV ?? 'development';
const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret && nodeEnv === 'production') {
  throw new Error('JWT_SECRET must be defined in production');
}

export const env = {
  port: Number(process.env.PORT ?? 5000),
  nodeEnv,
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  jwtSecret: jwtSecret ?? 'dev-only-verifiedlog-secret-change-in-env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
};
