
export type AuthActionName =
  | 'google'
  | 'email-continue'
  | 'password-login'
  | 'login-code-send'
  | 'login-code-confirm'
  | 'password-setup-request'
  | 'password-setup-confirm'
  | 'password-setup-submit'
  | 'signup';

let activeAction: AuthActionName | null = null;

let activeToken = 0;

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of Array.from(listeners)) {
    listener();
  }
}

export function subscribeToAuthFlowLock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveAuthAction(): AuthActionName | null {
  return activeAction;
}

export function isAuthFlowBusy(): boolean {
  return activeAction !== null;
}

export function acquireAuthFlowLock(action: AuthActionName): (() => void) | null {
  if (activeAction !== null) return null;

  activeAction = action;
  const token = ++activeToken;
  notify();

  let released = false;
  return () => {
    if (released || token !== activeToken || activeAction === null) return;
    released = true;
    activeAction = null;
    notify();
  };
}

export async function runExclusiveAuthAction(
  action: AuthActionName,
  work: () => Promise<void>,
): Promise<void> {
  const release = acquireAuthFlowLock(action);
  if (!release) return;

  try {
    await work();
  } finally {
    release();
  }
}
