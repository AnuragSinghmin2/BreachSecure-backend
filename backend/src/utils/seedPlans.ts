import { connectDatabase, disconnectDatabase } from '../config/database';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { logger } from './logger';

export const DEFAULT_PLANS = [
  {
    name: 'Free',
    slug: 'free',
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: 'USD',
    domainLimit: 1,
    seatLimit: 1,
    scanLimit: 10,
    searchLimit: 25,
    monitoringLimit: 1,
    apiLimit: 0,
    reportLimit: 2,
    features: [
      'Basic Email Exposure Search',
      '1 Monitored Domain',
      'Community Threat Intelligence',
      '2 Security Reports / Month',
      'Standard Email Alerts',
    ],
    isActive: true,
    sortOrder: 1,
  },
  {
    name: 'Starter',
    slug: 'starter',
    monthlyPrice: 49,
    yearlyPrice: 470,
    currency: 'USD',
    domainLimit: 5,
    seatLimit: 3,
    scanLimit: 100,
    searchLimit: 250,
    monitoringLimit: 5,
    apiLimit: 500,
    reportLimit: 10,
    features: [
      'Everything in Free',
      'Up to 5 Monitored Domains',
      '3 Team Member Seats',
      'Continuous Dark Web Scanning',
      '10 PDF/CSV Security Reports / Month',
      'REST API Access (500 calls/mo)',
      'Priority Email Support',
    ],
    isActive: true,
    sortOrder: 2,
  },
  {
    name: 'Professional',
    slug: 'professional',
    monthlyPrice: 149,
    yearlyPrice: 1430,
    currency: 'USD',
    domainLimit: 20,
    seatLimit: 10,
    scanLimit: 500,
    searchLimit: 1000,
    monitoringLimit: 20,
    apiLimit: 5000,
    reportLimit: 50,
    features: [
      'Everything in Starter',
      'Up to 20 Monitored Domains',
      '10 Team Member Seats',
      'Real-time Exposure Alerts',
      'Dark Web Pastebin & Forum Scraping',
      'OSINT Threat Feeds',
      '50 Custom PDF Reports / Month',
      'Slack & Webhook Integrations',
      'REST API Access (5,000 calls/mo)',
      'Dedicated Security Specialist Support',
    ],
    isActive: true,
    sortOrder: 3,
  },
  {
    name: 'Enterprise',
    slug: 'enterprise',
    monthlyPrice: 499,
    yearlyPrice: 4790,
    currency: 'USD',
    domainLimit: 100,
    seatLimit: 50,
    scanLimit: 5000,
    searchLimit: 10000,
    monitoringLimit: 100,
    apiLimit: 100000,
    reportLimit: 500,
    features: [
      'Everything in Professional',
      '100+ Monitored Domains',
      '50 Team Seats & Role-Based Access Control',
      'Custom Threat Intelligence Feeds',
      'SIEM / SOC Integrations (Splunk, Sentinel)',
      'Unlimited Historical Exposure Archives',
      'Unlimited API Access (Custom Quota)',
      'Executive Briefings & Custom SLAs',
      'Dedicated Account Manager & 24/7 Phone Support',
    ],
    isActive: true,
    sortOrder: 4,
  },
];

export async function seedPlans(): Promise<void> {
  try {
    await connectDatabase();
    logger.info('Seeding subscription plans...');

    for (const planData of DEFAULT_PLANS) {
      await SubscriptionPlan.findOneAndUpdate(
        { slug: planData.slug },
        { $set: planData },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      logger.info(`Seeded subscription plan: ${planData.name} (${planData.slug})`);
    }

    logger.info('Subscription plans successfully seeded!');
  } catch (error) {
    logger.error('Failed to seed subscription plans:', error);
    throw error;
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  seedPlans().catch(() => process.exit(1));
}
