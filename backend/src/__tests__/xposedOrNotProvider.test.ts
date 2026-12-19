import https from 'https';
import { EventEmitter } from 'events';
import { XposedOrNotBreachProvider } from '../providers/XposedOrNotBreachProvider';
import { EmailSearchCache } from '../models/EmailSearchCache';
import { AppError } from '../middleware/error.middleware';

jest.mock('https');
jest.mock('../models/EmailSearchCache', () => ({
  EmailSearchCache: {
    findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    findOneAndUpdate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  },
}));

function mockHttpsResponse(statusCode: number, responseBody: string, headers: Record<string, string> = {}) {
  const mockReq = new EventEmitter() as any;
  mockReq.end = jest.fn();
  mockReq.destroy = jest.fn();

  (https.request as jest.Mock).mockImplementation((options: any, callback: any) => {
    const mockRes = new EventEmitter() as any;
    mockRes.statusCode = statusCode;
    mockRes.headers = headers;
    mockRes.setEncoding = jest.fn();

    process.nextTick(() => {
      callback(mockRes);
      if (responseBody) {
        mockRes.emit('data', responseBody);
      }
      mockRes.emit('end');
    });

    return mockReq;
  });

  return mockReq;
}

describe('XposedOrNotBreachProvider', () => {
  let provider: XposedOrNotBreachProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    provider = new XposedOrNotBreachProvider();
  });

  describe('Provider Metadata', () => {
    it('reports correct name and configured status', () => {
      expect(provider.name).toBe('XposedOrNot');
      expect(provider.isConfigured).toBe(true);
    });
  });

  describe('lookupDomain', () => {
    it('returns needs_api_key state and informative message when API key is unset', async () => {
      const originalKey = process.env.XPOSEDORNOT_API_KEY;
      delete process.env.XPOSEDORNOT_API_KEY;

      try {
        const result = await provider.lookupDomain('example.com');
        expect(result.found).toBe(false);
        expect(result.domain).toBe('example.com');
        expect(result.status).toBe('needs_api_key');
        expect(result.message).toContain('XposedOrNot Domain API key');
      } finally {
        if (originalKey) process.env.XPOSEDORNOT_API_KEY = originalKey;
      }
    });

    it('masks exposed emails when API key is set and endpoint returns breaches', async () => {
      const originalKey = process.env.XPOSEDORNOT_API_KEY;
      process.env.XPOSEDORNOT_API_KEY = 'test-key-123';

      try {
        const mockDomainResponse = JSON.stringify({
          metrics: {
            Breaches_Details: [
              {
                breach: 'Acme Breach',
                domain: 'example.com',
                xposed_records: 1,
                xposed_data: 'Email,Password',
                password_risk: 'Yes',
                email: 'john.doe@example.com',
              },
            ],
          },
        });
        mockHttpsResponse(200, mockDomainResponse);

        const result = await provider.lookupDomain('example.com');
        expect(result.status).toBe('verified_available');
        expect(result.accounts).toBeDefined();
        expect(result.accounts!.length).toBe(1);
        expect(result.accounts![0].maskedEmail).toBe('j***e@example.com');
        expect(result.accounts![0].breachName).toBe('Acme Breach');
      } finally {
        if (originalKey) process.env.XPOSEDORNOT_API_KEY = originalKey;
        else delete process.env.XPOSEDORNOT_API_KEY;
      }
    });

    it('returns not_available_for_domain when response has no matching data for the requested domain', async () => {
      const originalKey = process.env.XPOSEDORNOT_API_KEY;
      process.env.XPOSEDORNOT_API_KEY = 'test-key-123';

      try {
        // Return metrics for a completely different domain (e.g. other-corp.com)
        const mockDomainResponse = JSON.stringify({
          metrics: {
            Breaches_Details: [
              {
                breach: 'Other Breach',
                domain: 'other-corp.com',
                email: 'staff@other-corp.com',
              },
            ],
          },
        });
        mockHttpsResponse(200, mockDomainResponse);

        const result = await provider.lookupDomain('unregistered-domain.com');

        // MUST return not_available_for_domain, NEVER verified_available or clean
        expect(result.status).toBe('not_available_for_domain');
        expect(result.supported).toBe(false);
        expect(result.found).toBe(false);
        expect(result.accounts).toEqual([]);
        expect(result.message).toContain('We could not check exposed accounts for this domain with the current data source');
      } finally {
        if (originalKey) process.env.XPOSEDORNOT_API_KEY = originalKey;
        else delete process.env.XPOSEDORNOT_API_KEY;
      }
    });

    it('returns not_available_for_domain when provider response contains empty Breaches_Details array', async () => {
      const originalKey = process.env.XPOSEDORNOT_API_KEY;
      process.env.XPOSEDORNOT_API_KEY = 'test-key-123';

      try {
        const mockEmptyResponse = JSON.stringify({
          metrics: {
            Breaches_Details: [],
          },
        });
        mockHttpsResponse(200, mockEmptyResponse);

        const result = await provider.lookupDomain('any-domain.com');

        expect(result.status).toBe('not_available_for_domain');
        expect(result.accounts).toEqual([]);
        expect(result.message).toContain('We could not check exposed accounts for this domain with the current data source');
      } finally {
        if (originalKey) process.env.XPOSEDORNOT_API_KEY = originalKey;
        else delete process.env.XPOSEDORNOT_API_KEY;
      }
    });
  });

  describe('lookupEmail', () => {
    it('successfully extracts breach names from nested array response (200 OK)', async () => {
      const mockApiData = JSON.stringify({
        breaches: [['Adobe', 'Canva', 'LinkedIn']],
      });
      mockHttpsResponse(200, mockApiData);

      const result = await provider.lookupEmail('victim@example.com');

      expect(result.found).toBe(true);
      expect(result.breachCount).toBe(3);
      expect(result.rawBreachNames).toEqual(['Adobe', 'Canva', 'LinkedIn']);
      expect(result.email).toBe('victim@example.com');
    });

    it('returns found: false and 0 breaches when XposedOrNot returns 404 (clean email)', async () => {
      mockHttpsResponse(404, JSON.stringify({ Error: 'Not found' }));

      const result = await provider.lookupEmail('clean-user@example.com');

      expect(result.found).toBe(false);
      expect(result.breachCount).toBe(0);
      expect(result.rawBreachNames).toEqual([]);
    });

    it('throws AppError 429 when XposedOrNot returns 429 Too Many Requests', async () => {
      mockHttpsResponse(429, 'Rate limit exceeded', { 'retry-after': '45' });

      await expect(provider.lookupEmail('busy@example.com')).rejects.toThrow(AppError);
    });

    it('serves from in-memory cache on subsequent requests without repeating HTTP calls', async () => {
      const mockApiData = JSON.stringify({
        breaches: [['Dropbox']],
      });
      mockHttpsResponse(200, mockApiData);

      const firstCall = await provider.lookupEmail('repeat@example.com');
      expect(firstCall.breachCount).toBe(1);
      expect(https.request).toHaveBeenCalledTimes(1);

      // Second call should hit the memory cache
      const secondCall = await provider.lookupEmail('repeat@example.com');
      expect(secondCall.breachCount).toBe(1);
      expect(https.request).toHaveBeenCalledTimes(1); // Not called again!
    });
  });

  describe('fetchFullCatalog', () => {
    it('fetches and maps raw XposedOrNot breach catalog into BreachRecord items', async () => {
      const mockCatalogData = JSON.stringify({
        exposedBreaches: [
          {
            breachID: 'TestBreach',
            domain: 'test.com',
            breachedDate: '2024-01-15',
            addedDate: '2024-02-01',
            details: 'A test breach description',
            industry: 'Technology',
            logo: 'https://test.com/logo.png',
            xposed_data: 'Email addresses; Passwords; Usernames',
            xposed_records: 1500000,
            passwordRisk: 'plain_text',
            searchable: true,
            verified: true,
          },
        ],
      });
      mockHttpsResponse(200, mockCatalogData);

      const breaches = await provider.fetchFullCatalog();

      expect(breaches).toHaveLength(1);
      const b = breaches[0];
      expect(b.name).toBe('TestBreach');
      expect(b.domain).toBe('test.com');
      expect(b.pwnCount).toBe(1500000);
      expect(b.dataClasses).toEqual(['Email addresses', 'Passwords', 'Usernames']);
      expect(b.severity).toBe('Critical'); // Derived from plaintext password
      expect(b.industry).toBe('Technology');
    });
  });
});
