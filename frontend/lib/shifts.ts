// Mirrors backend/src/core/shifts.ts.

export type Shift = {
  id: string;
  name: string;
  start: string; // "HH:mm"
  end: string; // "HH:mm"
};

export const MAX_SHIFTS = 10;

export const SHIFT_PRESETS: Omit<Shift, "id">[] = [
  { name: "Morning", start: "06:00", end: "12:00" },
  { name: "Day", start: "12:00", end: "18:00" },
  { name: "Evening", start: "18:00", end: "00:00" },
  { name: "Night", start: "00:00", end: "06:00" },
];

export function newShiftId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
}

export function readShifts(value: unknown): Shift[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (s): s is Shift =>
      s && typeof s.id === "string" && typeof s.name === "string" &&
      typeof s.start === "string" && typeof s.end === "string",
  );
}

function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "AM" : "PM"}`;
}

export function formatShiftTime(shift: Pick<Shift, "start" | "end">) {
  return `${formatTime(shift.start)}-${formatTime(shift.end)}`;
}

/** e.g. "Morning (6AM-12PM)" */
export function formatShift(shift: Shift) {
  return `${shift.name} (${formatShiftTime(shift)})`;
}

/** Returns an error message, or "" when the list is valid. */
export function validateShifts(shifts: Shift[]) {
  if (!shifts.length) return "Add at least one shift, or turn shifts off";
  if (shifts.length > MAX_SHIFTS) return `Add at most ${MAX_SHIFTS} shifts`;
  const names = new Set<string>();
  for (const shift of shifts) {
    const name = shift.name.trim();
    if (!name) return "Every shift needs a name";
    if (name.length > 40) return "Shift names must be 40 characters or fewer";
    if (names.has(name.toLowerCase())) return `Shift "${name}" is listed twice`;
    names.add(name.toLowerCase());
    if (!shift.start || !shift.end) return `Set start and end times for "${name}"`;
    if (shift.start === shift.end) return `"${name}" must end at a different time than it starts`;
  }
  return "";
}
