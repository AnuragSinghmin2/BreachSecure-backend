import { BreachProvider } from './BreachProvider.interface';
import {
  EmailLookupResult,
  DomainLookupResult,
  BreachSearchParams,
  BreachSearchResult,
  PasswordRangeResult,
  BreachRecord,
} from './types';

const SAMPLE_BREACHES: BreachRecord[] = [
  {
    id: 'br-col1',
    name: 'Collection #1',
    title: 'Collection #1 Compilation Dump',
    domain: 'collection1.io',
    breachDate: '2023-11-04',
    addedDate: '2023-11-05',
    pwnCount: 772904991,
    description:
      'A collection of multiple credential breaches comprising unique email addresses and plaintext passwords.',
    dataClasses: ['Email addresses', 'Passwords', 'IP addresses'],
    severity: 'High',
    isVerified: true,
    isFabricated: false,
    isSensitive: false,
    isRetired: false,
    isSpamList: false,
    sampleExposedFields: ['Email Address', 'Plaintext Password', 'IP Address'],
  },
  {
    id: 'br-linkedin',
    name: 'LinkedIn Scraping Incident',
    title: 'LinkedIn Public Profile Scraping Archive',
    domain: 'linkedin.com',
    breachDate: '2024-02-18',
    addedDate: '2024-02-20',
    pwnCount: 164611595,
    description:
      'Scraped professional network dataset containing user records, full names, workplace emails, and profile links.',
    dataClasses: ['Email addresses', 'Full names', 'Phone numbers', 'Work history'],
    severity: 'Medium',
    isVerified: true,
    isFabricated: false,
    isSensitive: false,
    isRetired: false,
    isSpamList: false,
    sampleExposedFields: ['Email Address', 'Full Name', 'Phone Number', 'Workplace'],
  },
  {
    id: 'br-adobe',
    name: 'Adobe Creative Cloud',
    title: 'Adobe Systems Account Breach',
    domain: 'adobe.com',
    breachDate: '2023-10-04',
    addedDate: '2023-10-06',
    pwnCount: 152445165,
    description:
      'Compromised customer identities including password hints, usernames, and encrypted payment details.',
    dataClasses: ['Email addresses', 'Password hints', 'Usernames', 'Passwords'],
    severity: 'Critical',
    isVerified: true,
    isFabricated: false,
    isSensitive: false,
    isRetired: false,
    isSpamList: false,
    sampleExposedFields: ['Email Address', 'Password Hint', 'Encrypted Password'],
  },
  {
    id: 'br-canva',
    name: 'Canva Design Platform',
    title: 'Canva Customer Database Incident',
    domain: 'canva.com',
    breachDate: '2024-05-12',
    addedDate: '2024-05-14',
    pwnCount: 137000000,
    description:
      'Unauthorized database breach compromising account customer names, email addresses, and bcrypt password hashes.',
    dataClasses: ['Email addresses', 'Full names', 'Passwords', 'Geographic locations'],
    severity: 'High',
    isVerified: true,
    isFabricated: false,
    isSensitive: false,
    isRetired: false,
    isSpamList: false,
    sampleExposedFields: ['Email Address', 'Name', 'Bcrypt Hash', 'Country'],
  },
  {
    id: 'br-dropbox',
    name: 'Dropbox File Sync',
    title: 'Dropbox Historic Cloud Compromise',
    domain: 'dropbox.com',
    breachDate: '2023-08-30',
    addedDate: '2023-09-01',
    pwnCount: 68648009,
    description:
      'Historic credentials archive containing salted SHA-1 and bcrypt hashed passwords.',
    dataClasses: ['Email addresses', 'Passwords'],
    severity: 'Medium',
    isVerified: true,
    isFabricated: false,
    isSensitive: false,
    isRetired: false,
    isSpamList: false,
    sampleExposedFields: ['Email Address', 'Hashed Password'],
  },
];

/**
 * Local development provider offering mock realistic threat intelligence data.
 * Useful for local feature development without incurring third-party API rate limits.
 */
export class LocalDevBreachProvider implements BreachProvider {
  readonly name = 'LocalDev';
  readonly isConfigured = true;

  async lookupEmail(email: string): Promise<EmailLookupResult> {
    const cleanEmail = (email || '').trim().toLowerCase();
    // Return sample breaches for test emails, or empty for clean queries
    const isCompromised = !cleanEmail.includes('clean') && !cleanEmail.includes('safe');

    const breaches = isCompromised ? SAMPLE_BREACHES.slice(0, 3) : [];

    return {
      found: breaches.length > 0,
      email: cleanEmail,
      breachCount: breaches.length,
      breaches,
      pastes: isCompromised
        ? [
            {
              id: 'paste-1',
              title: 'Combo-List 2024 Tech Drop',
              date: '2024-04-12',
              source: 'Pastebin',
              emailCount: 450,
            },
          ]
        : [],
      summary: {
        highRiskBreaches: breaches.filter((b) => b.severity === 'High' || b.severity === 'Critical')
          .length,
        exposedDataClasses: Array.from(new Set(breaches.flatMap((b) => b.dataClasses))),
        earliestBreach: breaches.length > 0 ? breaches[breaches.length - 1].breachDate ?? undefined : undefined,
        latestBreach: breaches.length > 0 ? breaches[0].breachDate ?? undefined : undefined,
      },
    };
  }

  async lookupDomain(domain: string): Promise<DomainLookupResult> {
    const cleanDomain = (domain || '').trim().toLowerCase();
    const isCompromised = !cleanDomain.includes('clean') && !cleanDomain.includes('safe');

    const breaches = isCompromised
      ? SAMPLE_BREACHES.filter((b) => (b.domain || '').includes(cleanDomain) || cleanDomain.length > 3)
      : [];

    return {
      found: breaches.length > 0,
      domain: cleanDomain,
      breachCount: breaches.length,
      breaches,
      subdomains: isCompromised
        ? [`vpn.${cleanDomain}`, `mail.${cleanDomain}`, `api.${cleanDomain}`, `portal.${cleanDomain}`]
        : [],
      employeeCountExposed: isCompromised ? 38 : 0,
      topDataClasses: ['Passwords', 'Emails', 'Session Tokens', 'Full Names'],
    };
  }

  async lookupDomainBreaches(domain: string): Promise<BreachRecord[]> {
    const cleanDomain = (domain || '').trim().toLowerCase();
    return SAMPLE_BREACHES.filter(
      (b) =>
        (b.domain || '').toLowerCase() === cleanDomain ||
        (!!b.domain && cleanDomain.includes(b.domain.toLowerCase()))
    );
  }

  async searchBreaches(params: BreachSearchParams): Promise<BreachSearchResult> {
    let results = [...SAMPLE_BREACHES];

    if (params.query) {
      const q = params.query.toLowerCase();
      results = results.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          (b.title || '').toLowerCase().includes(q) ||
          (b.domain || '').toLowerCase().includes(q) ||
          (b.description || '').toLowerCase().includes(q)
      );
    }

    if (params.domain) {
      const d = params.domain.toLowerCase();
      results = results.filter((b) => (b.domain || '').toLowerCase().includes(d));
    }

    if (params.severity) {
      results = results.filter((b) => b.severity === params.severity);
    }

    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));
    const startIndex = (page - 1) * limit;
    const paginated = results.slice(startIndex, startIndex + limit);

    return {
      total: results.length,
      page,
      limit,
      totalPages: Math.ceil(results.length / limit) || 1,
      breaches: paginated,
    };
  }

  async lookupPasswordRange(prefix: string): Promise<PasswordRangeResult> {
    const cleanPrefix = (prefix || '').trim().toUpperCase();

    // Sample suffixes for common SHA-1 prefixes
    const sampleSuffixes = [
      { suffix: '1E4C9B93F3F0682250B6CF8331B7EE68FD8', count: 384912 },
      { suffix: '7D82A4C2E4901B93A7F289410C5D81923AA', count: 12480 },
      { suffix: '00A2C9F8214D8B90A174E9381023D781F92', count: 432 },
    ];

    return {
      hashPrefix: cleanPrefix,
      totalMatches: sampleSuffixes.length,
      isPwned: sampleSuffixes.length > 0,
      suffixes: sampleSuffixes,
    };
  }
}
