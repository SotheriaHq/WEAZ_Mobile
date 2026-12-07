import { isAxiosError } from 'axios';

import { verifyEmail } from '@/src/api/AuthApi';

export type EmailVerificationOutcome =
  | { status: 'verified'; message: string }
  | { status: 'failed'; message: string; retryable: boolean };

const attempts = new Map<string, Promise<EmailVerificationOutcome>>();

export function getVerifyEmailErrorMessage(error: unknown): string {
  const responseData = (error as any)?.response?.data;
  const candidates = [
    responseData?.message,
    responseData?.data?.message,
    responseData?.error,
    (error as any)?.message,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  return 'Unable to verify email. The link may be invalid or expired.';
}

export function verifyEmailTokenOnce(rawToken: string): Promise<EmailVerificationOutcome> {
  const token = String(rawToken ?? '').trim();
  const existing = attempts.get(token);
  if (existing) return existing;

  const attempt: Promise<EmailVerificationOutcome> = verifyEmail(token).then(
    (response) => ({
      status: 'verified',
      message: response?.message || 'Your email has been verified.',
    }),
    (error: unknown) => ({
      status: 'failed',
      message: getVerifyEmailErrorMessage(error),
      retryable: isAxiosError(error) && !error.response,
    }),
  );

  attempts.set(token, attempt);
  void attempt.then((outcome) => {
    if (outcome.status === 'failed' && outcome.retryable) {
      attempts.delete(token);
    }
  });
  return attempt;
}
