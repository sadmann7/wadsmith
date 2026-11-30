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
  // Installing downloads the whole app and Freedoom, so it waits until the
  // page has loaded and the browser is idle.
  let cancel: (() => void) | undefined;
  const register = () => {
    // Safari has no requestIdleCallback.
    if ("requestIdleCallback" in window) {
      const idle = requestIdleCallback(install, { timeout: 10_000 });
      cancel = () => cancelIdleCallback(idle);
    } else {
      const timer = setTimeout(install, 1000);
      cancel = () => clearTimeout(timer);
    }
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
  return () => {
    window.removeEventListener("load", register);
    cancel?.();
  };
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

function install() {
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .catch((error: unknown) => console.error(error));
}
