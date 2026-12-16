import { expect, it } from 'vitest';
import { searchedFooter } from './chatScope';

it('says nothing for guests, so the public demo is unchanged', () => {
  expect(searchedFooter({ mode: 'wide', household_id: null, household_name: null }, false)).toBeNull();
  expect(searchedFooter({ mode: 'household', household_id: 'h1', household_name: 'Tremblay' }, false)).toBeNull();
});
it('says nothing when the event carried no scope', () => {
  expect(searchedFooter(undefined, true)).toBeNull();
});
it('names the household and the firm documents', () => {
  expect(searchedFooter({ mode: 'household', household_id: 'h1', household_name: 'Tremblay' }, true)).toBe('Searched: Tremblay household + firm documents');
});
it('copes with a household without a name', () => {
  expect(searchedFooter({ mode: 'household', household_id: 'h1', household_name: null }, true)).toBe('Searched: selected household + firm documents');
});
it('describes wide scope without claiming a count', () => {
  expect(searchedFooter({ mode: 'wide', household_id: null, household_name: null }, true)).toBe('Searched: all documents you can access');
});
