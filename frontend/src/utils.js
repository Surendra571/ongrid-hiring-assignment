export function calculatePageTotal(expenses) {
  if (!Array.isArray(expenses)) return 0;
  return expenses.reduce((sum, item) => {
    const val = Number(item?.amount);
    return sum + (Number.isFinite(val) ? val : 0);
  }, 0);
}

export function calculateTotalPages(total, perPage) {
  const safePerPage = Number(perPage) > 0 ? Number(perPage) : 10;
  const safeTotal = Number(total) > 0 ? Number(total) : 0;
  return Math.max(1, Math.ceil(safeTotal / safePerPage));
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data && typeof data.error === "string" && data.error) ||
      `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}
