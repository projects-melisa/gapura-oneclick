"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { purgePwaClientState } from "@/lib/pwa/client-state";

const LOGOUT_ENDPOINT = "/api/auth/logout";
const LOGOUT_REDIRECT = "/auth/login?logout=1";

let logoutInFlight = false;

function sendLogoutBeacon() {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([], { type: "application/json" });
      return navigator.sendBeacon(LOGOUT_ENDPOINT, blob);
    }
  } catch {
    // Ignore and fall back to fetch/hard redirect.
  }

  return false;
}

async function requestLogout() {
  try {
    await fetch(LOGOUT_ENDPOINT, {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    return true;
  } catch {
    return false;
  }
}

export function performOptimisticLogout(router?: AppRouterInstance | null) {
  if (logoutInFlight) return;
  logoutInFlight = true;

  try {
    purgePwaClientState();
  } catch {
    // PWA cleanup is best-effort and must not block logout.
  }

  const requestPromise = requestLogout().then((ok) => {
    if (ok) return;
    if (sendLogoutBeacon()) return;
    window.location.replace(LOGOUT_ENDPOINT);
  });

  if (router) {
    router.replace(LOGOUT_REDIRECT);
    router.refresh();
  } else {
    window.location.replace(LOGOUT_REDIRECT);
  }

  void requestPromise.finally(() => {
    logoutInFlight = false;
  });
}
