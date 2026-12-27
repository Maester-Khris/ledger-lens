interface Household {
  id: string;
  name: string;
}

export interface UserSession {
  token: string;
  expires_at: string;
  role: string;
  display_name: string;
  households: Household[];
}

const STORAGE_KEY = 'ledgerlens.session';

function parseSession(json: string): UserSession | null {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (parsed === null || typeof parsed !== 'object') return null;

    const candidate = parsed as Record<string, unknown>;

    if (typeof candidate.token !== 'string') return null;
    if (typeof candidate.expires_at !== 'string') return null;
    if (typeof candidate.role !== 'string') return null;
    if (typeof candidate.display_name !== 'string') return null;
    if (!Array.isArray(candidate.households)) return null;

    const expiresAtDate = Date.parse(candidate.expires_at);
    if (isNaN(expiresAtDate)) return null;

    const households = candidate.households as unknown[];
    for (const h of households) {
      if (h === null || typeof h !== 'object') return null;
      const household = h as Record<string, unknown>;
      if (typeof household.id !== 'string') return null;
      if (typeof household.name !== 'string') return null;
    }

    return {
      token: candidate.token,
      expires_at: candidate.expires_at,
      role: candidate.role,
      display_name: candidate.display_name,
      households: households as Household[],
    };
  } catch {
    return null;
  }
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function saveSession(session: UserSession): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Silently ignore storage errors
  }
}

export function clearSession(): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Silently ignore storage errors
  }
}

export function loadSession(now: number = Date.now()): UserSession | null {
  try {
    const storage = getStorage();
    if (!storage) return null;

    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return null;

    const session = parseSession(raw);
    if (session === null) {
      storage.removeItem(STORAGE_KEY);
      return null;
    }

    const expiresAt = Date.parse(session.expires_at);
    if (isNaN(expiresAt) || expiresAt <= now) {
      storage.removeItem(STORAGE_KEY);
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

export function authHeaders(now: number = Date.now()): Record<string, string> {
  const session = loadSession(now);
  if (!session) return {};
  return { Authorization: `Bearer ${session.token}` };
}
