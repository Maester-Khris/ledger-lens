import { authHeaders } from './session';

export async function openDocumentFile(url: string, event: { preventDefault(): void }): Promise<void> {
  const headers = authHeaders();
  if (!headers.Authorization) return;

  event.preventDefault();
  const tab = window.open('', '_blank');
  if (!tab) return;

  const hashIndex = url.indexOf('#');
  const path = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex);

  try {
    const response = await fetch(path, { headers });
    if (!response.ok) {
      tab.close();
      return;
    }
    tab.location.href = URL.createObjectURL(await response.blob()) + hash;
  } catch {
    tab.close();
  }
}
