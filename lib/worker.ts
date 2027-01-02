/**
 * Registers public/sw.js, or its new version. Each release has its own
 * address, so that the offline page is saved anew.
 */
export async function registerWorker(): Promise<void> {
  await navigator.serviceWorker?.register(`/sw.js?v=${process.env.RELEASE}`);
}
