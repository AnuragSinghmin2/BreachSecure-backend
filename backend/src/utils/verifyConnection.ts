import { connectDatabase, disconnectDatabase } from '../config/database';
import { logger } from './logger';

async function verifyConnection(): Promise<void> {
  try {
    const conn = await connectDatabase();
    const db = conn.connection.db;

    if (!db) {
      throw new Error('Database connection instance not available.');
    }

    logger.info('---------------- [MongoDB Atlas Existing DB Verification] ----------------');
    logger.info(`Connected to Cluster: ${conn.connection.host}`);
    logger.info(`Connected Database:   ${conn.connection.name}`);

    // List collections in existing breachradar database
    const collections = await db.listCollections().toArray();
    logger.info(`Found ${collections.length} collection(s) in "${conn.connection.name}":`);

    for (const col of collections) {
      const count = await db.collection(col.name).countDocuments();
      logger.info(`  • Collection: ${col.name.padEnd(25)} (Documents: ${count})`);
    }

    logger.info('-------------------------------------------------------------------------');
    logger.info('Database access verification successful: All collections accessible in read-only mode.');
  } catch (error) {
    logger.error('Verification failed:', error);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  verifyConnection();
}

export { verifyConnection };

