export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  // A worker left by a production build on the same port would serve its
  // cached files to the dev server.
  if (process.env.NODE_ENV !== "production") {
    void navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) void registration.unregister();
    });
    return;
  }
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .catch((error: unknown) => console.error(error));
}

// A browser can say it's online with no working connection, so only its
// "offline" is trusted.
export function getIsOffline() {
  return (
    typeof navigator !== "undefined" &&
    "onLine" in navigator &&
    !navigator.onLine
  );
}
