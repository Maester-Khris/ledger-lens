import type { TurnScope } from '../api';

export function searchedFooter(scope: TurnScope | undefined, signedIn: boolean): string | null {
  if (!signedIn || !scope) {
    return null;
  }

  if (scope.mode === 'household') {
    const householdName = scope.household_name;
    if (householdName === null) {
      return 'Searched: selected household + firm documents';
    }
    return `Searched: ${householdName} household + firm documents`;
  }

  if (scope.mode === 'wide') {
    return 'Searched: all documents you can access';
  }

  return null;
}
