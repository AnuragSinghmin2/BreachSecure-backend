import {
  getBreachProvider,
  setBreachProvider,
  resetBreachProvider,
  NotConfiguredBreachProvider,
  LocalDevBreachProvider,
} from '../providers';

describe('BreachProvider Abstraction & Factory', () => {
  beforeEach(() => {
    resetBreachProvider();
  });

  afterAll(() => {
    resetBreachProvider();
  });

  describe('NotConfiguredBreachProvider', () => {
    const provider = new NotConfiguredBreachProvider();

    it('reports isConfigured as false', () => {
      expect(provider.isConfigured).toBe(false);
      expect(provider.name).toBe('NotConfigured');
    });

    it('handles lookupEmail without crashing and returns safe empty result', async () => {
      const result = await provider.lookupEmail('victim@example.com');
      expect(result).toEqual({
        found: false,
        email: 'victim@example.com',
        breachCount: 0,
        breaches: [],
        pastes: [],
        summary: {
          highRiskBreaches: 0,
          exposedDataClasses: [],
        },
      });
    });

    it('handles lookupDomain without crashing and returns safe empty result', async () => {
      const result = await provider.lookupDomain('example.com');
      expect(result).toEqual({
        found: false,
        domain: 'example.com',
        breachCount: 0,
        breaches: [],
        subdomains: [],
        employeeCountExposed: 0,
        topDataClasses: [],
      });
    });

    it('handles searchBreaches safely', async () => {
      const result = await provider.searchBreaches({ query: 'adobe' });
      expect(result).toEqual({
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
        breaches: [],
      });
    });

    it('handles lookupPasswordRange safely without throwing', async () => {
      const result = await provider.lookupPasswordRange('5BAA6');
      expect(result).toEqual({
        hashPrefix: '5BAA6',
        totalMatches: 0,
        isPwned: false,
        suffixes: [],
      });
    });
  });

  describe('LocalDevBreachProvider', () => {
    const provider = new LocalDevBreachProvider();

    it('reports isConfigured as true and returns sample breach data', async () => {
      expect(provider.isConfigured).toBe(true);
      const emailResult = await provider.lookupEmail('target@company.org');
      expect(emailResult.found).toBe(true);
      expect(emailResult.breaches.length).toBeGreaterThan(0);
      expect(emailResult.breachCount).toBe(emailResult.breaches.length);
    });

    it('handles domain lookup and returns mock subdomains and breaches', async () => {
      const domainResult = await provider.lookupDomain('targetcorp.net');
      expect(domainResult.found).toBe(true);
      expect(domainResult.subdomains?.length).toBeGreaterThan(0);
    });

    it('searches breach catalog with text filters', async () => {
      const searchResult = await provider.searchBreaches({ query: 'Collection' });
      expect(searchResult.total).toBeGreaterThanOrEqual(1);
      expect(searchResult.breaches[0].name).toContain('Collection');
    });

    it('returns password range matches for hash prefixes', async () => {
      const pwnedResult = await provider.lookupPasswordRange('5BAA6');
      expect(pwnedResult.isPwned).toBe(true);
      expect(pwnedResult.suffixes.length).toBeGreaterThan(0);
    });
  });

  describe('Provider Factory & Injection', () => {
    it('allows manual injection via setBreachProvider', () => {
      const customProvider = new NotConfiguredBreachProvider();
      setBreachProvider(customProvider);
      expect(getBreachProvider()).toBe(customProvider);
    });
  });
});
