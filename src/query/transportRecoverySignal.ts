// Transport health is a hint from actual ARU requests, not a claim about
// the phone's network or account. No independent polling or new dependency.
let unavailable = false;
const listeners = new Set<() => void>();
export function noteTransportUnavailable() { unavailable = true; }
export function noteTransportResponse() {
  if (!unavailable) return;
  unavailable = false;
  for (const listener of [...listeners]) listener();
}
export function subscribeTransportRecovery(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
