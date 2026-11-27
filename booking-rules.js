
export const SERVICES = [
  "Preventive care",
  "Cosmetic dentistry",
  "Orthodontics",
  "Restorative care",
  "Children’s dentistry",
  "Dental consultation"
];

export const TIMES = [
  "09:00",
  "10:00",
  "11:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00"
];

export function manilaNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());

  const get = type =>
    parts.find(p => p.type === type)?.value;

  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`
  };
}

export function maximumDate() {
  const today = manilaNow().date;

  const date = new Date(today + "T00:00:00Z");

  date.setUTCDate(date.getUTCDate() + 60);

  return date.toISOString().slice(0, 10);
}

export function validateDate(date) {
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return "Please select a valid date.";
  }

  const parsed = new Date(date + "T00:00:00Z");

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    return "Invalid appointment date.";
  }

  if (date < manilaNow().date) {
    return "Past dates are not available.";
  }

  if (date > maximumDate()) {
    return "Appointments can only be requested up to 60 days ahead.";
  }

  if (parsed.getUTCDay() === 0) {
    return "The clinic is closed on Sundays.";
  }

  return null;
}

export function validateSlot(date, time) {
  const dateError = validateDate(date);

  if (dateError) return dateError;

  if (!TIMES.includes(time)) {
    return "Invalid appointment time.";
  }

  const now = manilaNow();

  if (date === now.date && time <= now.time) {
    return "This appointment time has already passed.";
  }

  return null;
}

export async function getAvailableSlots(db, date) {
  const result = await db.prepare(`
    SELECT preferred_time
    FROM appointments
    WHERE preferred_date = ?
      AND status = 'approved'
  `).bind(date).all();

  const occupied = new Set(
    result.results.map(row => row.preferred_time)
  );

  return TIMES.map(time => ({
    time,
    available:
      !occupied.has(time) &&
      !validateSlot(date, time)
  }));
}

export async function slotIsBooked(
  db,
  date,
  time,
  excludedId = ""
) {
  const result = await db.prepare(`
    SELECT id
    FROM appointments
    WHERE preferred_date = ?
      AND preferred_time = ?
      AND status = 'approved'
      AND id != ?
    LIMIT 1
  `).bind(
    date,
    time,
    excludedId
  ).first();

  return Boolean(result);
}
