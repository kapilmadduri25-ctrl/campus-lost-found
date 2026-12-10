require('dotenv').config();
const logger = require('./src/utils/logger');
const app = require('./src/app');
const { connectDB, closeDB, migrate } = require('./src/config/db');

const PORT = process.env.PORT || 5000;

(async () => {
  try {
    // a placeholder secret means anyone can mint a token: refuse to run like that
    if (process.env.NODE_ENV === 'production') {
      const secret = process.env.JWT_SECRET || '';
      if (secret.length < 32 || /change_this|your_secret|example/i.test(secret)) {
        logger.error('[fatal] JWT_SECRET is missing, too short, or still the example value.');
        logger.error('[fatal] Set a random secret of 32+ characters before running in production.');
        process.exit(1);
      }
    }

    await connectDB();
    await migrate(); // idempotent: keeps the deployed schema in step with the code

    const mailer = require('./src/utils/mailer');
    const port = Number(process.env.SMTP_PORT || 587);
    if (!mailer.isConfigured()) {
      logger.info('[mail] no SMTP configured - reset links are written to this log only');
    } else {
      logger.info(`SMTP configured: ${process.env.SMTP_HOST}:${port}`);
      if (process.env.RENDER && (port === 587 || port === 465 || port === 25)) {
        logger.warn(`WARNING: hosted platforms usually block outbound port ${port}.`);
        logger.warn('[mail] If mail fails, set SMTP_PORT=2525 (Brevo accepts 2525).');
      }
      // verify asynchronously: a bad port must not delay the health check
      mailer.verify().then((result) => {
        if (result.ok) {
          logger.info('[mail] SMTP verified - reset links will be delivered');
        } else {
          logger.error(`SMTP check FAILED: ${result.reason}`);
          logger.error('[mail] check the host, the port (try 2525), the SMTP login and that MAIL_FROM is a verified sender');
        }
      });
    }

    const server = app.listen(PORT, () => {
      require('./src/utils/banner').printBanner(PORT);
    });

    // graceful shutdown - Render sends SIGTERM on every redeploy
    const shutdown = (signal) => {
      logger.info(`${signal} received, closing connections`);
      server.close(async () => {
        await closeDB();
        process.exit(0);
      });
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    logger.error('[server] Failed to start:', err.message);
    process.exit(1);
  }
})();
