import { hashPassword, comparePassword } from '../utils/password';

describe('Password Utility', () => {
  it('should hash a password correctly and return a valid bcrypt hash', async () => {
    const raw = 'SecureP@ssw0rd!2026';
    const hash = await hashPassword(raw);

    expect(hash).not.toEqual(raw);
    expect(hash.startsWith('$2')).toBe(true);
  });

  it('should return true when comparing correct password', async () => {
    const raw = 'SecureP@ssw0rd!2026';
    const hash = await hashPassword(raw);
    const result = await comparePassword(raw, hash);

    expect(result).toBe(true);
  });

  it('should return false when comparing incorrect password', async () => {
    const raw = 'SecureP@ssw0rd!2026';
    const hash = await hashPassword(raw);
    const result = await comparePassword('WrongPassword', hash);

    expect(result).toBe(false);
  });
});
