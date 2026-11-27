import { z } from "zod";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const shiftSchema = z
  .object({
    id: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1, "Enter a shift name").max(40),
    start: z.string().regex(TIME, "Invalid start time"),
    end: z.string().regex(TIME, "Invalid end time"),
  })
  // Overnight shifts (e.g. 22:00-06:00) are allowed; zero-length ones are not.
  .refine((s) => s.start !== s.end, {
    message: "Shift start and end must differ",
    path: ["end"],
  });

export type Shift = z.infer<typeof shiftSchema>;

export const shiftList = z
  .array(shiftSchema)
  .max(10, "Add at most 10 shifts")
  .refine(
    (shifts) => new Set(shifts.map((s) => s.id)).size === shifts.length,
    "Duplicate shift ids",
  )
  .refine(
    (shifts) =>
      new Set(shifts.map((s) => s.name.toLowerCase())).size === shifts.length,
    "Shift names must be unique",
  );

/** Reads a job's stored shifts, ignoring anything malformed. */
export function readShifts(value: unknown): Shift[] {
  const parsed = z.array(shiftSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
}

function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "AM" : "PM"}`;
}

/** e.g. "Morning (6AM-12PM)" — stored on applications as a snapshot. */
export function formatShift(shift: Shift) {
  return `${shift.name} (${formatTime(shift.start)}-${formatTime(shift.end)})`;
}
