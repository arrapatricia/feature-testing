import { hasRealCreds } from './env';
import { acquireLock, releaseLock } from './state';

/** Serialise credentialed runs on this machine; the returned function is Playwright's teardown. */
export default async function globalSetup() {
  if (!hasRealCreds) return;
  acquireLock();
  return async () => releaseLock();
}
