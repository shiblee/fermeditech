// Password rules for every new password (registration, reset, invitation, change). The API enforces them;
// the forms show them as a live checklist with a strength meter, so both always agree.

export type PasswordRule = "length" | "lower" | "upper" | "number" | "symbol";

export const PASSWORD_MIN_LENGTH = 12;

const CHECKS: Record<PasswordRule, (p: string) => boolean> = {
  length: (p) => [...p].length >= PASSWORD_MIN_LENGTH,
  lower: (p) => /\p{Ll}/u.test(p),
  upper: (p) => /\p{Lu}/u.test(p),
  number: (p) => /\p{Nd}/u.test(p),
  symbol: (p) => /[^\p{L}\p{Nd}\s]/u.test(p),
};

export const PASSWORD_RULES = Object.keys(CHECKS) as PasswordRule[];

/** Which rules a password meets. */
export function passwordChecks(p: string): Record<PasswordRule, boolean> {
  return Object.fromEntries(PASSWORD_RULES.map((r) => [r, CHECKS[r](p)])) as Record<PasswordRule, boolean>;
}

/** Rules the password does not meet yet; empty means it is accepted. */
export function passwordProblems(p: string): PasswordRule[] {
  return PASSWORD_RULES.filter((r) => !CHECKS[r](p));
}

/**
 * Strength from 0 to 4 for the meter: 0 empty, 1 weak, 2 fair, 3 good (all rules met), 4 strong
 * (all rules met and 16 or more characters). Repeated or sequential characters count as weak.
 */
export function passwordStrength(p: string): 0 | 1 | 2 | 3 | 4 {
  if (!p) return 0;
  const met = PASSWORD_RULES.length - passwordProblems(p).length;
  if (met < PASSWORD_RULES.length) return met <= 2 ? 1 : 2;
  if (/(.)\1{3,}/u.test(p) || /^(?:0123|1234|2345|3456|4567|5678|6789|abcd|qwer|pass)/iu.test(p)) return 2;
  return [...p].length >= 16 ? 4 : 3;
}
