export function sandboxFor(url: string): string {
  const sameOrigin = url.startsWith("/") || (() => {
    try {
      return new URL(url).host === window.location.host;
    } catch {
      return false;
    }
  })();
  // allow-scripts + allow-same-origin together let a frame remove its own sandbox.
  // First-party static apps need both for the postMessage bridge; external frames never get same-origin.
  return sameOrigin
    ? "allow-scripts allow-same-origin allow-forms allow-popups"
    : "allow-scripts allow-forms allow-popups";
}
