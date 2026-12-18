import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const { env } = vi.hoisted(() => ({ env: vi.fn() }));
vi.mock('../config/env', () => ({ loadServerEnv: env }));
import { SignupRaffleAliasKeyError, signupRaffleAliasKey } from './database';
import { maskedCsv } from './local';
const supabase = 'supabase-service-role-key-0000';
const hash = 'request-hash-secret-0000';
beforeEach(() => env.mockReset());

it('derives the alias key from the request-hash secret when the environment has no Supabase key (AWS tasks)', () => {
  env.mockReturnValue({ REQUEST_HASH_SECRET: hash });
  const key = signupRaffleAliasKey();
  expect(key).toHaveLength(32);
  expect(signupRaffleAliasKey().equals(key)).toBe(true);
  // Not the secret itself: the alias key has its own HKDF label.
  expect(key.equals(Buffer.from(hash).subarray(0, 32))).toBe(false);
});
it('keeps the key an environment already had when it still has the Supabase key', () => {
  env.mockReturnValue({ SUPABASE_SERVICE_ROLE_KEY: supabase, REQUEST_HASH_SECRET: hash });
  const withBoth = signupRaffleAliasKey();
  env.mockReturnValue({ SUPABASE_SERVICE_ROLE_KEY: supabase });
  expect(signupRaffleAliasKey().equals(withBoth)).toBe(true);
  env.mockReturnValue({ REQUEST_HASH_SECRET: hash });
  expect(signupRaffleAliasKey().equals(withBoth)).toBe(false);
});
it('gives the participant export and the winner export the same alias for the same member', () => {
  env.mockReturnValue({ REQUEST_HASH_SECRET: hash });
  const row = { userId: '00000000-0000-4000-8000-000000000001', entries: 3 };
  const alias = (csv: string) => csv.split('\r\n')[1].split(',')[0];
  expect(alias(maskedCsv([row], signupRaffleAliasKey()))).toBe(alias(maskedCsv([{ ...row, usd: 100 }], signupRaffleAliasKey())));
  const first = alias(maskedCsv([row], signupRaffleAliasKey()));
  env.mockReturnValue({ REQUEST_HASH_SECRET: `${hash}-other` });
  expect(alias(maskedCsv([row], signupRaffleAliasKey()))).not.toBe(first);
});
it('fails with a named error and a fixed code when neither secret is configured', () => {
  env.mockReturnValue({});
  let caught: unknown;
  try { signupRaffleAliasKey(); } catch (error) { caught = error; }
  expect(caught).toBeInstanceOf(SignupRaffleAliasKeyError);
  expect(caught).toMatchObject({ name: 'SignupRaffleAliasKeyError', code: 'SIGNUP_RAFFLE_ALIAS_KEY_UNAVAILABLE', message: 'SIGNUP_RAFFLE_ALIAS_KEY_UNAVAILABLE' });
});
