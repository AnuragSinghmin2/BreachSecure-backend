import dns from 'dns';
import mongoose, { ConnectOptions } from 'mongoose';
import { env, loadedEnvPath, validateEnv } from './env';
import { logger } from '../utils/logger';

export interface ParsedMongoInfo {
  normalizedUri: string;
  scheme: string;
  username?: string;
  hostname?: string;
  dbName?: string;
  isAtlas: boolean;
  hasAuthSourceInUri: boolean;
  determinedAuthSource?: string;
}

/**
 * Safely redacts credentials from any MongoDB connection string or error message.
 * Guaranteed to NEVER leak password or partial tokens even if multiple '@' exist.
 */
export function sanitizeMongoUri(uri: string): string {
  try {
    const schemeMatch = uri.match(/^(mongodb(?:\+srv)?:\/\/)/i);
    if (!schemeMatch) {
      // If no scheme, mask any user:pass@ pattern in string (e.g. error messages)
      return uri.replace(/\/\/[^@]+@/g, '//***:***@');
    }
    const scheme = schemeMatch[1];
    const afterScheme = uri.slice(scheme.length);
    const lastAtIndex = afterScheme.lastIndexOf('@');
    if (lastAtIndex === -1) {
      return uri; // No credentials in URI
    }
    const hostAndRest = afterScheme.slice(lastAtIndex + 1);
    return `${scheme}***:***@${hostAndRest}`;
  } catch {
    return '[REDACTED_URI]';
  }
}

/**
 * Safely encodes username and password according to RFC 3986 without double-encoding,
 * handles unescaped special characters, and validates URI components.
 */
export function parseAndNormalizeMongoUri(rawUri: string): ParsedMongoInfo {
  let uri = (rawUri || '').trim();
  // Strip enclosing quotes if present in .env
  if ((uri.startsWith('"') && uri.endsWith('"')) || (uri.startsWith("'") && uri.endsWith("'"))) {
    uri = uri.slice(1, -1).trim();
  }

  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    throw new Error('MONGODB_URI must start with "mongodb://" or "mongodb+srv://".');
  }

  if (uri.includes('<') || uri.includes('>')) {
    throw new Error(
      'MONGODB_URI contains unreplaced placeholder brackets (< or >). Please replace <PASSWORD> with actual credentials in your .env file.'
    );
  }

  const schemeMatch = uri.match(/^(mongodb(?:\+srv)?:\/\/)/i);
  if (!schemeMatch) {
    throw new Error('Invalid MongoDB connection scheme.');
  }

  const scheme = schemeMatch[1];
  const afterScheme = uri.slice(scheme.length);
  const lastAtIndex = afterScheme.lastIndexOf('@');

  let username: string | undefined;
  let hostname: string | undefined;
  let dbName: string | undefined;

  let hostAndRest: string;

  if (lastAtIndex !== -1) {
    const authPart = afterScheme.slice(0, lastAtIndex);
    hostAndRest = afterScheme.slice(lastAtIndex + 1);

    const firstColon = authPart.indexOf(':');
    let rawUser = authPart;
    let rawPass = '';
    if (firstColon !== -1) {
      rawUser = authPart.slice(0, firstColon);
      rawPass = authPart.slice(firstColon + 1);
    }

    const normalizeComponent = (comp: string): string => {
      try {
        const decoded = decodeURIComponent(comp);
        return encodeURIComponent(decoded);
      } catch {
        // If decoding failed due to stray '%' not followed by hex digits, escape '%' first
        const fixed = comp.replace(/%(?![0-9A-Fa-f]{2})/g, '%25');
        try {
          const decoded = decodeURIComponent(fixed);
          return encodeURIComponent(decoded);
        } catch {
          return encodeURIComponent(comp);
        }
      }
    };

    const safeUser = normalizeComponent(rawUser);
    const safePass = normalizeComponent(rawPass);
    username = rawUser;

    uri = `${scheme}${safeUser}:${safePass}@${hostAndRest}`;
  } else {
    hostAndRest = afterScheme;
  }

  // Parse hostname and database name
  const pathSlashIndex = hostAndRest.indexOf('/');
  const queryQuestionIndex = hostAndRest.indexOf('?');

  if (pathSlashIndex !== -1) {
    hostname = hostAndRest.slice(0, pathSlashIndex);
    const afterSlash = hostAndRest.slice(pathSlashIndex + 1);
    const qIdx = afterSlash.indexOf('?');
    dbName = qIdx !== -1 ? afterSlash.slice(0, qIdx) : afterSlash;
  } else if (queryQuestionIndex !== -1) {
    hostname = hostAndRest.slice(0, queryQuestionIndex);
  } else {
    hostname = hostAndRest;
  }

  // Clean empty dbName
  if (!dbName || dbName.trim() === '') {
    dbName = 'breachradar';
  }

  const isAtlas = (hostname || '').toLowerCase().includes('mongodb.net') || scheme.toLowerCase().startsWith('mongodb+srv');
  const hasAuthSourceInUri = uri.includes('authSource=');
  const determinedAuthSource = hasAuthSourceInUri
    ? undefined
    : (env.MONGODB_AUTH_SOURCE || (isAtlas ? 'admin' : undefined));

  return {
    normalizedUri: uri,
    scheme,
    username,
    hostname,
    dbName,
    isAtlas,
    hasAuthSourceInUri,
    determinedAuthSource,
  };
}

let isConnecting = false;
let connectionPromise: Promise<typeof mongoose> | null = null;
let listenersRegistered = false;

function setupConnectionEventListeners(): void {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    logger.info(`[Database] Mongoose connection event: Connected to database "${mongoose.connection.name}"`);
  });

  mongoose.connection.on('error', (err) => {
    const safeMsg = sanitizeMongoUri(err instanceof Error ? err.message : String(err));
    logger.error(`[Database] Mongoose connection error event: ${safeMsg}`);
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('[Database] Mongoose disconnected from MongoDB.');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('[Database] Mongoose reconnected to MongoDB.');
  });
}

let dnsConfigured = false;

/**
 * Configures Node.js DNS resolver servers for c-ares.
 * Resolves querySrv ECONNREFUSED on environments (e.g. Windows) where the local OS DNS
 * fails to resolve MongoDB Atlas SRV records.
 */
export function configureMongoDns(isAtlas = false): void {
  if (dnsConfigured) return;
  const rawServers = process.env.DNS_SERVERS?.trim();
  // Only override OS/container DNS when DNS_SERVERS is explicitly provided or for Atlas SRV on Windows/dev
  if (!rawServers && (!isAtlas || process.platform !== 'win32')) {
    return;
  }
  try {
    const servers = rawServers
      ? rawServers.split(',').map((s) => s.trim()).filter(Boolean)
      : ['8.8.8.8', '1.1.1.1'];

    dns.setServers(servers);
    dnsConfigured = true;
    logger.info(`[Database] Configured DNS resolution servers: ${servers.join(', ')}`);
  } catch (error) {
    logger.warn(
      `[Database] Failed to configure custom DNS servers: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export async function connectDatabase(): Promise<typeof mongoose> {
  validateEnv();

  // If already connected, return existing connection
  if (mongoose.connection.readyState === 1) {
    logger.debug('[Database] Already connected to MongoDB.');
    return mongoose;
  }

  // If connection is in progress, reuse the same promise to prevent multiple connections
  if (isConnecting && connectionPromise) {
    logger.debug('[Database] Connection already in progress, awaiting existing connection promise...');
    return connectionPromise;
  }

  if (!env.MONGODB_URI) {
    const errorMsg = '[Database] MONGODB_URI is not defined in environment variables.';
    logger.error(errorMsg);
    throw new Error(errorMsg);
  }

  const parsed = parseAndNormalizeMongoUri(env.MONGODB_URI);

  // Configure custom DNS only when explicitly requested or needed for Atlas SRV resolution
  configureMongoDns(parsed.isAtlas);

  // Safe Diagnostic Logs: Show loaded env, host, db, username, authSource — NEVER print password or full URI
  logger.info('================ [MongoDB Atlas Connection Audit] ================');
  logger.info(`[Database] Active Environment File: ${loadedEnvPath || 'System / Default environment'}`);
  logger.info(`[Database] Target Host:             ${parsed.hostname || 'unknown'}`);
  logger.info(`[Database] Target Database:         ${parsed.dbName || 'breachradar'}`);
  logger.info(`[Database] Authenticated Username:  ${parsed.username || 'Anonymous / None'}`);
  logger.info(`[Database] Protocol / Scheme:       ${parsed.scheme}`);
  logger.info(`[Database] Atlas Cluster Detected:  ${parsed.isAtlas ? 'YES (Atlas Cloud)' : 'NO (Local/Self-hosted)'}`);
  logger.info(`[Database] AuthSource:              ${parsed.hasAuthSourceInUri ? 'Specified in URI query' : (parsed.determinedAuthSource ? `${parsed.determinedAuthSource} (determined for Atlas)` : 'Default (same as db)')}`);
  logger.info(`[Database] Connection URI:          ${sanitizeMongoUri(parsed.normalizedUri)}`);
  logger.info('==================================================================');

  // Verify database name and cluster host
  const EXPECTED_HOST = 'anu-backend.zgsfa1j.mongodb.net';
  const EXPECTED_DB = 'breachradar';

  if (parsed.hostname && parsed.hostname !== EXPECTED_HOST) {
    logger.warn(`[Database] Warning: Hostname "${parsed.hostname}" differs from standard BreachRadar cluster "${EXPECTED_HOST}".`);
  }
  if (parsed.dbName && parsed.dbName !== EXPECTED_DB) {
    logger.warn(`[Database] Warning: Database name "${parsed.dbName}" differs from standard BreachRadar database "${EXPECTED_DB}".`);
  }

  setupConnectionEventListeners();

  const connectOptions: ConnectOptions = {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 10000,
    maxPoolSize: 10,
    minPoolSize: 2,
    dbName: parsed.dbName || 'breachradar',
  };

  if (parsed.determinedAuthSource) {
    connectOptions.authSource = parsed.determinedAuthSource;
  }

  isConnecting = true;
  connectionPromise = (async () => {
    try {
      mongoose.set('strictQuery', true);
      const conn = await mongoose.connect(parsed.normalizedUri, connectOptions);
      logger.info(`[DB] connected: ${conn.connection.host}/${conn.connection.name}`);
      logger.info(`[Database] Successfully connected to MongoDB Atlas! (Cluster: ${conn.connection.host}, Database: ${conn.connection.name})`);
      isConnecting = false;
      return conn;
    } catch (error: any) {
      isConnecting = false;
      connectionPromise = null;

      const rawMsg = error instanceof Error ? error.message : String(error);
      const sanitizedMsg = sanitizeMongoUri(rawMsg);
      const errorCode = error?.code || error?.codeName;

      logger.error(`[Database] MongoDB Connection Error [Code: ${errorCode || 'N/A'}]: ${sanitizedMsg}`);

      // Provide detailed, actionable troubleshooting steps for Atlas issues
      if (errorCode === 8000 || rawMsg.includes('bad auth') || rawMsg.includes('authentication failed')) {
        logger.error('---------------- [MongoDB Atlas Authentication Diagnostics] ----------------');
        logger.error('Authentication failed against MongoDB Atlas. Please verify:');
        logger.error(` 1. Database User: Ensure user "${parsed.username}" exists in MongoDB Atlas under "Security" -> "Database Access".`);
        logger.error(' 2. Password: Ensure the password in backend/.env is accurate and does not have leading/trailing spaces.');
        logger.error(` 3. Database Privileges: Ensure "${parsed.username}" has "readWrite" privileges on "${parsed.dbName || 'breachradar'}" or "readWriteAnyDatabase".`);
        logger.error(' 4. Network Access (IP Whitelist): In Atlas -> "Network Access", ensure your current public IP address is allowed (or 0.0.0.0/0 for dev).');
        logger.error(' 5. AuthSource: Atlas users are created in the "admin" authentication database.');
        logger.error('-----------------------------------------------------------------------------');
      } else if (rawMsg.includes('ServerSelectionError') || rawMsg.includes('timed out') || rawMsg.includes('querySrv') || rawMsg.includes('ECONNREFUSED')) {
        logger.error('---------------- [MongoDB Atlas Network Diagnostics] ----------------');
        logger.error('Could not reach the MongoDB Atlas cluster. Please check:');
        logger.error(' 1. Internet connection and DNS resolution for anu-backend.zgsfa1j.mongodb.net.');
        logger.error(' 2. Atlas Network Access: Your IP must be whitelisted under "Security" -> "Network Access".');
        logger.error(' 3. Cluster status: Verify that your cluster is not paused or terminated in the Atlas console.');
        logger.error('-----------------------------------------------------------------------');
      }

      if (env.IS_PRODUCTION) {
        logger.error('[Database] Failing fast in production environment due to DB connection failure.');
        process.exit(1);
      }
      throw error;
    }
  })();

  return connectionPromise;
}

export async function disconnectDatabase(): Promise<void> {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      logger.info('[Database] Disconnected from MongoDB');
    }
  } catch (error) {
    logger.error('[Database] Error disconnecting from MongoDB:', error);
  } finally {
    isConnecting = false;
    connectionPromise = null;
  }
}
