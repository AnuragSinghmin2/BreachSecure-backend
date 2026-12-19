import { registerSchema, loginSchema } from '../validators/auth.validator';

describe('Auth Validators', () => {
  it('should validate valid registration payload', () => {
    const validData = {
      name: 'John Analyst',
      email: 'analyst@company.com',
      password: 'SuperSecretPassword123!',
    };

    const result = registerSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it('should reject registration payload with short password', () => {
    const invalidData = {
      name: 'John Analyst',
      email: 'analyst@company.com',
      password: 'short',
    };

    const result = registerSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });

  it('should accept a supported signup persona', () => {
    const result = registerSchema.safeParse({
      name: 'Jordan Security',
      email: 'jordan@company.com',
      password: 'SecurePassword123!',
      signupPersona: 'security_professional',
    });

    expect(result.success).toBe(true);
  });

  it('should reject an unsupported signup persona', () => {
    const result = registerSchema.safeParse({
      name: 'Jordan Security',
      email: 'jordan@company.com',
      password: 'SecurePassword123!',
      signupPersona: 'admin',
    });

    expect(result.success).toBe(false);
  });

  it('should reject login payload with invalid email', () => {
    const invalidData = {
      email: 'not-an-email',
      password: 'somepassword',
    };

    const result = loginSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
  });
});
