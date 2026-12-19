export interface MaskedDataResult {
  maskedText: string;
  redactedTypes: string[];
  hadSensitiveData: boolean;
}

export function maskEmailIdentifier(email: string): string {
  const trimmed = (email || '').trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const dotIndex = domain.indexOf('.');
  const domPrefix = dotIndex > 0 ? domain.slice(0, dotIndex) : domain;
  const domSuffix = dotIndex > 0 ? domain.slice(dotIndex) : '';
  const visibleLocal = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
  const visibleDom = domPrefix.length > 2 ? domPrefix.slice(0, 2) : domPrefix.slice(0, 1);
  return `${visibleLocal}***@${visibleDom}***${domSuffix}`;
}

/**
 * Redacts credentials, tokens, hashes, emails, and PII from threat-intel snippets
 * so full plaintext secrets are never stored in MongoDB or returned to the client.
 */
export function maskSensitiveData(input: string, maxLength = 420): MaskedDataResult {
  if (!input || typeof input !== 'string') {
    return { maskedText: '', redactedTypes: [], hadSensitiveData: false };
  }

  let text = input.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  const redacted = new Set<string>();

  // 1. Key=Value / Key:Value secrets
  const kvSecretRegex =
    /\b(password|passwd|pwd|pass|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth(?:orization)?)\b(\s*[:=]\s*)(?:"([^"]*)"|'([^']*)'|([^\s,;]+))/gi;
  text = text.replace(kvSecretRegex, (_m, key, sep) => {
    redacted.add('secret_field');
    return `${key}${sep}[REDACTED_SECRET]`;
  });

  // 2. Credential combo lines: email@domain.com:Password123
  const comboRegex =
    /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})([:|;])([^\s,;]{3,})/g;
  text = text.replace(comboRegex, (_m, email, delim) => {
    redacted.add('email_address');
    redacted.add('credential_password');
    return `${maskEmailIdentifier(email)}${delim}[REDACTED_PASSWORD]`;
  });

  // 3. JWT tokens
  const jwtRegex = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
  text = text.replace(jwtRegex, () => {
    redacted.add('jwt_token');
    return 'eyJ***[REDACTED_JWT]';
  });

  // 4. API key / token prefixes
  const apiTokenRegex =
    /\b(sk_live_[A-Za-z0-9]{10,}|sk_test_[A-Za-z0-9]{10,}|pk_live_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{12,}|AKIA[0-9A-Z]{12,}|xox[baprs]-[A-Za-z0-9-]{10,}|br_(?:live|test)_[A-Za-z0-9_]{8,}|AIza[0-9A-Za-z_-]{20,})\b/g;
  text = text.replace(apiTokenRegex, (tok) => {
    redacted.add('api_token');
    return `${tok.slice(0, 6)}***[REDACTED]`;
  });

  // 5. Long hex secrets / SHA-256 / bcrypt password hashes
  const hashRegex = /(\$2[aby]\$\d{2}\$[./A-Za-z0-9]{20,}|\b[a-f0-9]{32,64}\b)/gi;
  text = text.replace(hashRegex, (h) => {
    redacted.add('password_hash');
    return `${h.slice(0, 6)}...[REDACTED_HASH]`;
  });

  // 6. Remaining standalone email addresses
  const emailRegex = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
  text = text.replace(emailRegex, (email) => {
    redacted.add('email_address');
    return maskEmailIdentifier(email);
  });

  // 7. SSN-like patterns
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  text = text.replace(ssnRegex, () => {
    redacted.add('ssn');
    return '***-**-[REDACTED]';
  });

  // 8. Payment card-like 13-16 digit sequences
  const ccRegex = /\b(?:\d[ -]*?){13,16}\b/g;
  text = text.replace(ccRegex, (digits) => {
    const cleaned = digits.replace(/\D/g, '');
    if (cleaned.length >= 13 && cleaned.length <= 16) {
      redacted.add('payment_card');
      return `****-****-****-${cleaned.slice(-4)}`;
    }
    return digits;
  });

  if (text.length > maxLength) {
    text = `${text.slice(0, maxLength - 3)}...`;
  }

  return {
    maskedText: text,
    redactedTypes: Array.from(redacted),
    hadSensitiveData: redacted.size > 0,
  };
}
