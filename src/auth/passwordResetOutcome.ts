export async function submitPasswordReset(submit: () => Promise<unknown>) {
  try {
    await submit();
    return { kind: 'confirmed' } as const;
  } catch (error) {
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    if (typeof status !== 'number' || status >= 500) return { kind: 'unconfirmed' } as const;
    return { kind: 'rejected', error } as const;
  }
}
