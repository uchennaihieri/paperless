"use client";

export type ESaveAdminScope =
  | "health"
  | "audit"
  | "rate"
  | "deposit"
  | "team"
  | "bank_management"
  | "payout"
  | "reconciliation"
  | "system"
  | "support";

export interface ESaveScopeDefinition {
  value: ESaveAdminScope;
  label: string;
  route?: string;
}

export const ESAVE_ADMIN_SCOPES: ESaveScopeDefinition[] = [
  { value: "health", label: "Health", route: "/dashboard/esave/health" },
  { value: "audit", label: "Audit", route: "/dashboard/esave/audit" },
  { value: "rate", label: "Rate", route: "/dashboard/esave/rate" },
  { value: "team", label: "Team", route: "/dashboard/esave/team" },
  { value: "bank_management", label: "Bank Management", route: "/dashboard/esave/bank" },
  { value: "payout", label: "Payout", route: "/dashboard/esave/payout" },
  { value: "reconciliation", label: "Reconciliation", route: "/dashboard/esave/reconciliation" },
  { value: "system", label: "System Config", route: "/dashboard/esave/system-config" },
  { value: "deposit", label: "Deposit" },
  { value: "support", label: "Support" },
];

export const ESAVE_SCOPE_LABELS: Record<string, string> = Object.fromEntries(
  ESAVE_ADMIN_SCOPES.map((s) => [s.value, s.label])
);

const STORAGE_KEYS = {
  token: "esave_token",
  refreshToken: "esave_refresh_token",
  userId: "esave_user_id",
  phone: "esave_phone",
  scopes: "esave_scopes",
  expiresAt: "esave_expires_at",
  deviceId: "esave_device_id",
} as const;

export function getESaveApiUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_ESAVE_BASE || "").replace(/\/+$/, "");
  const cleanPath = path.replace(/^\/+/, "");
  return `${base}/${cleanPath}`;
}

export function getESaveDeviceId(): string {
  if (typeof window === "undefined") {
    return process.env.NEXT_PUBLIC_ESAVE_DEVICE || "web";
  }

  let deviceId = localStorage.getItem(STORAGE_KEYS.deviceId);
  if (!deviceId) {
    const prefix = process.env.NEXT_PUBLIC_ESAVE_DEVICE || "web";
    const randomPart =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    deviceId = `${prefix}-${randomPart}`;
    localStorage.setItem(STORAGE_KEYS.deviceId, deviceId);
  }
  return deviceId;
}

export function getESaveDeviceHeaders(): Record<string, string> {
  return {
    "x-device-id": getESaveDeviceId(),
    "x-platform": "web",
    "x-device-name":
      typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 120) : "FINCALite Web",
  };
}

export function saveESaveSession(payload: {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  user?: {
    id?: string;
    phone?: string;
    scopes?: string[];
  };
  fallbackPhone?: string;
}): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.token, payload.accessToken);
  if (payload.refreshToken) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, payload.refreshToken);
  }
  if (payload.user?.id) {
    localStorage.setItem(STORAGE_KEYS.userId, String(payload.user.id));
  }
  const phone = payload.user?.phone || payload.fallbackPhone;
  if (phone) {
    localStorage.setItem(STORAGE_KEYS.phone, phone);
  }
  const scopes = Array.isArray(payload.user?.scopes) ? payload.user.scopes : [];
  localStorage.setItem(STORAGE_KEYS.scopes, JSON.stringify(scopes));
  if (payload.expiresIn && Number.isFinite(payload.expiresIn)) {
    localStorage.setItem(
      STORAGE_KEYS.expiresAt,
      String(Date.now() + payload.expiresIn * 1000)
    );
  }
}

export function getESaveToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(STORAGE_KEYS.token);
}

export function getESaveScopes(): ESaveAdminScope[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.scopes);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setESaveScopesStorage(scopes: string[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEYS.scopes, JSON.stringify(scopes));
}

export function getESaveFirstRoute(scopes: string[]): string | null {
  for (const def of ESAVE_ADMIN_SCOPES) {
    if (def.route && scopes.includes(def.value)) {
      return def.route;
    }
  }
  return null;
}

export function clearESaveSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEYS.token);
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
  localStorage.removeItem(STORAGE_KEYS.userId);
  localStorage.removeItem(STORAGE_KEYS.phone);
  localStorage.removeItem(STORAGE_KEYS.scopes);
  localStorage.removeItem(STORAGE_KEYS.expiresAt);
}

export async function logoutESave(): Promise<void> {
  const token = getESaveToken();
  if (token) {
    try {
      await fetch(getESaveApiUrl("/v1/auth/logout"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...getESaveDeviceHeaders(),
        },
      });
    } catch {
      // Best-effort revocation; always clear local session regardless.
    }
  }
  clearESaveSession();
}

let activeRefreshPromise: Promise<string | null> | null = null;

async function refreshESaveAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;

  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
    const userId = localStorage.getItem(STORAGE_KEYS.userId);

    if (!refreshToken || !userId) {
      return null;
    }

    try {
      const res = await fetch(getESaveApiUrl("/v1/auth/refresh"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getESaveDeviceHeaders(),
        },
        body: JSON.stringify({ refreshToken, userId }),
      });

      if (!res.ok) {
        return null;
      }

      const json = await res.json().catch(() => null);
      const data = json?.data || json;

      if (!data?.accessToken) {
        return null;
      }

      localStorage.setItem(STORAGE_KEYS.token, data.accessToken);
      if (data.refreshToken) {
        localStorage.setItem(STORAGE_KEYS.refreshToken, data.refreshToken);
      }
      if (data.expiresIn && Number.isFinite(data.expiresIn)) {
        localStorage.setItem(
          STORAGE_KEYS.expiresAt,
          String(Date.now() + data.expiresIn * 1000)
        );
      }

      return data.accessToken as string;
    } catch {
      return null;
    }
  })().finally(() => {
    activeRefreshPromise = null;
  });

  return activeRefreshPromise;
}

export async function esaveFetch(
  path: string,
  init: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<Response> {
  const { skipAuthRedirect, headers: customHeaders, ...rest } = init;

  const buildHeaders = (token: string | null) => {
    const merged = new Headers(customHeaders);
    if (!merged.has("Content-Type") && !(rest.body instanceof FormData)) {
      merged.set("Content-Type", "application/json");
    }
    const devHeaders = getESaveDeviceHeaders();
    Object.entries(devHeaders).forEach(([k, v]) => {
      if (!merged.has(k)) merged.set(k, v);
    });
    if (token) {
      merged.set("Authorization", `Bearer ${token}`);
    }
    return merged;
  };

  const url = getESaveApiUrl(path);
  let res = await fetch(url, {
    ...rest,
    headers: buildHeaders(getESaveToken()),
    cache: rest.cache ?? "no-store",
  });

  if (res.status === 401) {
    const newToken = await refreshESaveAccessToken();
    if (newToken) {
      res = await fetch(url, {
        ...rest,
        headers: buildHeaders(newToken),
        cache: rest.cache ?? "no-store",
      });
    }

    if (res.status === 401) {
      clearESaveSession();
      if (!skipAuthRedirect && typeof window !== "undefined") {
        window.location.href = "/dashboard/workflow";
      }
    }
  }

  return res;
}

export function extractESaveError(responseJson: any, fallback: string): string {
  if (!responseJson) return fallback;
  if (Array.isArray(responseJson.errors) && responseJson.errors.length > 0) {
    const details = responseJson.errors
      .map((e: any) =>
        typeof e === "string"
          ? e
          : e?.message || (e?.field && e?.constraints ? `${e.field}: ${Object.values(e.constraints).join(", ")}` : JSON.stringify(e))
      )
      .filter(Boolean)
      .join("; ");
    if (details) return details;
  }
  if (responseJson.errors && typeof responseJson.errors === "object" && !Array.isArray(responseJson.errors)) {
    const details = Object.entries(responseJson.errors)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
      .join("; ");
    if (details) return details;
  }
  if (Array.isArray(responseJson.message)) {
    return responseJson.message.join("; ");
  }
  return responseJson.message || responseJson.error || responseJson.description || fallback;
}
