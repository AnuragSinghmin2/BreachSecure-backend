import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { ensureBreachCatalogIndexes } from '@breachradar/shared';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const mongoUri =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI ||
  process.env.DATABASE_URL ||
  'mongodb://localhost:27017/breachradar';

let isDbConnected = false;

export async function connectWorkerDatabase(): Promise<typeof mongoose | null> {
  if (isDbConnected) return mongoose;
  try {
    await mongoose.connect(mongoUri);
    isDbConnected = true;
    console.log('[Worker:DB] Connected to MongoDB database successfully.');
    try {
      const col = mongoose.connection.db?.collection('breachcatalogs');
      if (col) {
        await ensureBreachCatalogIndexes(col as any, console);
      }
    } catch (idxErr: any) {
      console.warn('[Worker:DB] BreachCatalog index check warning:', idxErr?.message || idxErr);
    }
    return mongoose;
  } catch (err: any) {
    console.warn(`[Worker:DB] Notice: Could not connect to MongoDB (${err.message}).`);
    return null;
  }
}
