import { createContext, useContext, type ReactNode } from 'react';
import { HOUSEHOLDS, entitlementLine, type Household, type RoleId } from '../data/scope';

export interface ScopeValue {
  role: RoleId;
  setRole: (r: RoleId) => void;
  householdId: string | null;
  setHousehold: (id: string | null) => void;
  mode: 'household' | 'wide';
  selected: Household | undefined;
  visibleIds: string[];
  visible: Household[];
  firmWide: boolean;
  entitlement: string;
  label: string;
  inScope: (householdId: string | null | undefined) => boolean;
}

const ALL_IDS = HOUSEHOLDS.map((h) => h.id);

// Fixed firm-wide demo scope: no household selector or role switcher in this app.
const FIXED_SCOPE: ScopeValue = {
  role: 'billing',
  setRole: () => undefined,
  householdId: null,
  setHousehold: () => undefined,
  mode: 'wide',
  selected: undefined,
  visibleIds: ALL_IDS,
  visible: HOUSEHOLDS,
  firmWide: true,
  entitlement: entitlementLine('billing'),
  label: 'all demo households',
  inScope: () => true,
};

const Ctx = createContext<ScopeValue>(FIXED_SCOPE);

export function ScopeProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={FIXED_SCOPE}>{children}</Ctx.Provider>;
}

export function useScope(): ScopeValue {
  return useContext(Ctx);
}
