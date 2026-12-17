'use client';

import { useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const CACHE_KEY = 'unfugly_auth_methods';
const CACHE_TTL_MS = 10 * 60 * 1000;

export interface AuthMethods {
  otp: boolean;
  password: boolean;
  spPassword: boolean;
  extensionSp: boolean;
  extensionAcademia: boolean;
}

/**
 * Safe defaults: Student Portal password login is retired (SRM is Google-only), so it stays
 * hidden unless the backend explicitly says it is enabled. Email OTP is always the default.
 */
export const DEFAULT_AUTH_METHODS: AuthMethods = {
  otp: true,
  password: true,
  spPassword: false,
  extensionSp: true,
  extensionAcademia: true,
};

/** Error code the backend returns (HTTP 410) when a client still calls a retired SP password route. */
export const SP_PASSWORD_RETIRED = 'SP_PASSWORD_RETIRED';

let inflight: Promise<AuthMethods> | null = null;

function readCache(): AuthMethods | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { at, methods } = JSON.parse(raw);
    if (Date.now() - at > CACHE_TTL_MS) return null;
    return { ...DEFAULT_AUTH_METHODS, ...methods };
  } catch {
    return null;
  }
}

/** GET /api/v2/auth/methods (public). Never throws; falls back to the safe defaults. */
export function fetchAuthMethods(force = false): Promise<AuthMethods> {
  if (!force) {
    const cached = readCache();
    if (cached) return Promise.resolve(cached);
    if (inflight) return inflight;
  }
  inflight = fetch(`${API_URL}/api/v2/auth/methods`)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      const methods: AuthMethods = { ...DEFAULT_AUTH_METHODS, ...(data?.methods || {}) };
      if (data?.methods) {
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), methods })); } catch { /* ignore */ }
      }
      return methods;
    })
    .catch(() => DEFAULT_AUTH_METHODS)
    .finally(() => { inflight = null; });
  return inflight;
}

/** True when a failed response means "this password route is retired, switch to OTP". */
export function isSpPasswordRetired(res: { status: number }, data: unknown): boolean {
  const code = data && typeof data === 'object' ? (data as { code?: unknown }).code : undefined;
  return res.status === 410 || code === SP_PASSWORD_RETIRED;
}

export function useAuthMethods(): { methods: AuthMethods; loaded: boolean } {
  const [methods, setMethods] = useState<AuthMethods>(DEFAULT_AUTH_METHODS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchAuthMethods().then((m) => {
      if (!alive) return;
      setMethods(m);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, []);

  return { methods, loaded };
}

/** What the backend says the signed-in student still has to do (`needs` on /auth/me). */
export type AccountNeed = 'batch' | 'sp_link' | 'sp_reconnect' | 'academia_link' | 'gender';

/**
 * GET /api/v2/auth/me, reduced to its `needs` list. Never throws and never redirects: this
 * only drives an informational banner, so any failure simply means "nothing to show".
 */
export function fetchAccountNeeds(): Promise<AccountNeed[]> {
  let token: string | null = null;
  try { token = localStorage.getItem('unfugly_token'); } catch { /* ignore */ }
  return fetch(`${API_URL}/api/v2/auth/me`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => (Array.isArray(data?.needs) ? (data.needs as AccountNeed[]) : []))
    .catch(() => []);
}

export function useAccountNeeds(): AccountNeed[] {
  const [needs, setNeeds] = useState<AccountNeed[]>([]);

  useEffect(() => {
    let alive = true;
    fetchAccountNeeds().then((n) => { if (alive) setNeeds(n); });
    return () => { alive = false; };
  }, []);

  return needs;
}
