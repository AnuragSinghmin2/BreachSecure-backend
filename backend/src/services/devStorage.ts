import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import slugify from 'slugify';
import { SignupPersona, UserRole, UserStatus } from '@breachradar/shared';

export interface DevUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  emailVerified: boolean;
  verificationToken?: string;
  verificationTokenExpires?: string;
  resetPasswordToken?: string;
  resetPasswordExpires?: string;
  signupPersona?: SignupPersona;
  role: UserRole;
  status: UserStatus;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DevOrg {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface DevWorkspace {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface DevSubscription {
  id: string;
  organizationId: string;
  planId: {
    id: string;
    name: string;
    slug: string;
    monthlyPrice: number;
    yearlyPrice: number;
  };
  status: string;
  billingCycle: string;
  provider: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  createdAt: string;
  updatedAt: string;
}

export interface DevRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdByIp?: string;
  revokedAt?: string;
  revokedByIp?: string;
}

interface DevDatabaseData {
  users: DevUser[];
  organizations: DevOrg[];
  workspaces: DevWorkspace[];
  subscriptions: DevSubscription[];
  refreshTokens: DevRefreshToken[];
}

const storageDir = path.resolve(process.cwd(), 'data');
const storageFile = path.join(storageDir, 'dev_database.json');

class DevStorage {
  private data: DevDatabaseData = {
    users: [],
    organizations: [],
    workspaces: [],
    subscriptions: [],
    refreshTokens: [],
  };

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }
      if (fs.existsSync(storageFile)) {
        const raw = fs.readFileSync(storageFile, 'utf-8');
        this.data = JSON.parse(raw);
      } else {
        this.save();
      }
    } catch {
      this.data = {
        users: [],
        organizations: [],
        workspaces: [],
        subscriptions: [],
        refreshTokens: [],
      };
    }
  }

  private save(): void {
    try {
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }
      fs.writeFileSync(storageFile, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (e) {
      // ignore
    }
  }

  findUserByEmail(email: string): DevUser | null {
    const norm = email.toLowerCase().trim();
    return this.data.users.find((u) => u.email.toLowerCase() === norm) || null;
  }

  findUserById(id: string): DevUser | null {
    return this.data.users.find((u) => u.id === id) || null;
  }

  findUserByVerificationToken(token: string): DevUser | null {
    return this.data.users.find((u) => u.verificationToken === token) || null;
  }

  findUserByResetToken(token: string): DevUser | null {
    return this.data.users.find((u) => u.resetPasswordToken === token) || null;
  }

  createUser(params: {
    name: string;
    email: string;
    passwordHash: string;
    signupPersona?: SignupPersona;
    verificationToken?: string;
    verificationTokenExpires?: Date;
  }): DevUser {
    const now = new Date().toISOString();
    const newUser: DevUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      name: params.name,
      email: params.email.toLowerCase().trim(),
      passwordHash: params.passwordHash,
      emailVerified: false,
      verificationToken: params.verificationToken,
      verificationTokenExpires: params.verificationTokenExpires?.toISOString(),
      signupPersona: params.signupPersona || 'security_professional',
      role: 'user',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.data.users.push(newUser);
    this.save();
    return newUser;
  }

  updateUser(id: string, updates: Partial<DevUser>): DevUser | null {
    const user = this.findUserById(id);
    if (!user) return null;
    Object.assign(user, updates, { updatedAt: new Date().toISOString() });
    this.save();
    return user;
  }

  createOrganization(name: string, ownerId: string): DevOrg {
    const now = new Date().toISOString();
    let slug = slugify(name, { lower: true, strict: true });
    if (this.data.organizations.some((o) => o.slug === slug)) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }
    const newOrg: DevOrg = {
      id: `org_${crypto.randomBytes(8).toString('hex')}`,
      name,
      slug,
      ownerId,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.data.organizations.push(newOrg);
    this.save();
    return newOrg;
  }

  getOrganizationForUser(userId: string): DevOrg | null {
    return this.data.organizations.find((o) => o.ownerId === userId) || null;
  }

  createWorkspace(organizationId: string, name: string): DevWorkspace {
    const now = new Date().toISOString();
    let slug = slugify(name, { lower: true, strict: true });
    if (this.data.workspaces.some((w) => w.organizationId === organizationId && w.slug === slug)) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }
    const newWs: DevWorkspace = {
      id: `ws_${crypto.randomBytes(8).toString('hex')}`,
      organizationId,
      name,
      slug,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.data.workspaces.push(newWs);
    this.save();
    return newWs;
  }

  getDefaultWorkspaceForOrg(organizationId: string): DevWorkspace | null {
    return this.data.workspaces.find((w) => w.organizationId === organizationId && w.status === 'active') || null;
  }

  createSubscription(organizationId: string): DevSubscription {
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const sub: DevSubscription = {
      id: `sub_${crypto.randomBytes(8).toString('hex')}`,
      organizationId,
      planId: {
        id: 'plan_free',
        name: 'Free',
        slug: 'free',
        monthlyPrice: 0,
        yearlyPrice: 0,
      },
      status: 'active',
      billingCycle: 'monthly',
      provider: 'free_tier',
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: periodEnd.toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.data.subscriptions.push(sub);
    this.save();
    return sub;
  }

  getSubscriptionForOrg(organizationId: string): DevSubscription | null {
    return this.data.subscriptions.find((s) => s.organizationId === organizationId) || null;
  }

  createRefreshToken(params: { userId: string; tokenHash: string; expiresAt: Date; createdByIp?: string }): DevRefreshToken {
    const token: DevRefreshToken = {
      id: `rt_${crypto.randomBytes(8).toString('hex')}`,
      userId: params.userId,
      tokenHash: params.tokenHash,
      expiresAt: params.expiresAt.toISOString(),
      createdByIp: params.createdByIp,
    };
    this.data.refreshTokens.push(token);
    this.save();
    return token;
  }

  revokeRefreshToken(tokenHash: string, ip?: string): void {
    const token = this.data.refreshTokens.find((r) => r.tokenHash === tokenHash);
    if (token) {
      token.revokedAt = new Date().toISOString();
      token.revokedByIp = ip;
      this.save();
    }
  }
}

export const devStorage = new DevStorage();
