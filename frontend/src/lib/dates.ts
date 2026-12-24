// A date of birth is a calendar day, not a moment. Build it from the local
// date parts: toISOString() converts to UTC first and can return the day before.
export function toBirthDate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}T00:00:00.000Z`;
}
