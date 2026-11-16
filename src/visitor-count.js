export async function initVisitorCount() {
  const badge = document.querySelector('#visitor-count');
  if (!badge) return;
  try {
    const key = 'utilitybench.visitor-id';
    let id = localStorage.getItem(key);
    if (!id || !/^[0-9a-f]{32}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(key, id);
      // Across concurrent tabs, use the value currently stored for this origin.
      id = localStorage.getItem(key);
    }
    const response = await fetch(new URL('../api/visitors', import.meta.url), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({id}),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return;
    const {total} = await response.json();
    if (!Number.isSafeInteger(total) || total < 1) return;
    const formatted = new Intl.NumberFormat('en-US').format(total);
    badge.querySelector('span').textContent = formatted;
    badge.setAttribute('aria-label', `${formatted} unique browsers`);
    badge.hidden = false;
  } catch {
    // An unavailable count must not block rendering or look like zero visitors.
  }
}
