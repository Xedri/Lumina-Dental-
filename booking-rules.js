
export const SERVICES = [
  "Preventive care",
  "Cosmetic dentistry",
  "Orthodontics",
  "Restorative care",
  "Children’s dentistry",
  "Dental consultation"
];

export const TIMES = Array.from(
  { length: 23 },
  (_, i) => `${String(i).padStart(2, "0")}:00`
);

// ========================================
// MANILA DATE AND TIME
// ========================================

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
  const date = new Date(
    manilaNow().date + "T00:00:00Z"
  );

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
    return "Past dates are unavailable.";
  }

  if (date > maximumDate()) {
    return "Booking is limited to 60 days in advance.";
  }

  return null;
}

export function validateSlot(date, time) {
  const error = validateDate(date);

  if (error) return error;

  if (!TIMES.includes(time)) {
    return "Invalid appointment time.";
  }

  const now = manilaNow();

  if (date === now.date && time <= now.time) {
    return "This appointment time has already passed.";
  }

  return null;
}

export function validDentistId(id) {
  return (
    typeof id === "string" &&
    /^[a-zA-Z0-9-]{1,80}$/.test(id)
  );
}

export function weekday(date) {
  return new Date(
    date + "T00:00:00Z"
  ).getUTCDay();
}

// ========================================
// DENTIST DIRECTORY
// ========================================

export async function getDentists(db, service = "") {
  const result = await db.prepare(`
    SELECT
      d.id,
      d.full_name,
      d.specialty,
      d.description,
      d.image_url
    FROM dentists AS d
    WHERE d.is_active = 1

      AND (
        ? = ''
        OR EXISTS (
          SELECT 1
          FROM dentist_services AS ds
          WHERE ds.dentist_id = d.id
            AND ds.service = ?
        )
      )

    ORDER BY d.full_name
  `).bind(service, service).all();

  return result.results;
}

// ========================================
// ATOMIC SQL BOOKING CONDITIONS
// ========================================

// These conditions are shared by public
// submissions and administrator updates.
//
// All appointment durations are 60 minutes.

export const ELIGIBLE_SLOT_SQL = `
  EXISTS (
    SELECT 1
    FROM dentists AS d

    JOIN dentist_services AS ds
      ON ds.dentist_id = d.id

    JOIN dentist_schedules AS s
      ON s.dentist_id = d.id

    WHERE d.id = ?
      AND ds.service = ?
      AND d.is_active = 1
      AND s.is_available = 1
      AND s.day_of_week = ?

      AND s.start_time <= ?

      AND time(?, '+60 minutes') <= time(s.end_time)

      AND (
        s.break_start IS NULL
        OR time(?, '+60 minutes') <= time(s.break_start)
        OR ? >= s.break_end
      )

      AND NOT EXISTS (
        SELECT 1
        FROM dentist_unavailable_dates AS u
        WHERE u.dentist_id = d.id
          AND u.unavailable_date = ?
      )
  )
`;

export function eligibleSlotParams(
  dentistId,
  service,
  date,
  time
) {
  return [
    dentistId,
    service,
    weekday(date),
    time,
    time,
    time,
    time,
    date
  ];
}

// An unresolved legacy appointment blocks
// the entire clinic slot.

export const FREE_SLOT_SQL = `
  NOT EXISTS (
    SELECT 1
    FROM appointments AS occupied
    WHERE occupied.preferred_date = ?
      AND occupied.preferred_time = ?
      AND occupied.status = 'approved'

      AND (
        occupied.dentist_id = ?
        OR occupied.dentist_id = 'dentist-legacy'
        OR occupied.dentist_id IS NULL
      )

      AND occupied.id != ?
  )
`;

export function freeSlotParams(
  dentistId,
  date,
  time,
  excludedId = ""
) {
  return [
    date,
    time,
    dentistId,
    excludedId
  ];
}

// ========================================
// CHECK AN INDIVIDUAL SLOT
// ========================================

export async function dentistSlotAllowed(
  db,
  dentistId,
  service,
  date,
  time
) {
  const row = await db.prepare(`
    SELECT ${ELIGIBLE_SLOT_SQL} AS allowed
  `).bind(
    ...eligibleSlotParams(
      dentistId,
      service,
      date,
      time
    )
  ).first();

  return Number(row?.allowed) === 1;
}

export async function slotIsBooked(
  db,
  dentistId,
  date,
  time,
  excludedId = ""
) {
  const row = await db.prepare(`
    SELECT ${FREE_SLOT_SQL} AS available
  `).bind(
    ...freeSlotParams(
      dentistId,
      date,
      time,
      excludedId
    )
  ).first();

  return Number(row?.available) !== 1;
}

// ========================================
// GET DENTIST AVAILABILITY
// ========================================

function minutes(time) {
  const [h, m] = time.split(":").map(Number);

  return h * 60 + m;
}

export async function getAvailableSlots(
  db,
  dentistId,
  service,
  date
) {
  const schedule = await db.prepare(`
    SELECT
      s.start_time,
      s.end_time,
      s.break_start,
      s.break_end

    FROM dentist_schedules AS s

    JOIN dentists AS d
      ON d.id = s.dentist_id

    JOIN dentist_services AS ds
      ON ds.dentist_id = d.id

    WHERE d.id = ?
      AND ds.service = ?
      AND d.is_active = 1
      AND s.is_available = 1
      AND s.day_of_week = ?

      AND NOT EXISTS (
        SELECT 1
        FROM dentist_unavailable_dates AS u
        WHERE u.dentist_id = d.id
          AND u.unavailable_date = ?
      )

    LIMIT 1
  `).bind(
    dentistId,
    service,
    weekday(date),
    date
  ).first();

  if (!schedule) {
    return [];
  }

  const result = await db.prepare(`
    SELECT preferred_time
    FROM appointments
    WHERE preferred_date = ?
      AND status = 'approved'

      AND (
        dentist_id = ?
        OR dentist_id = 'dentist-legacy'
        OR dentist_id IS NULL
      )
  `).bind(date, dentistId).all();

  const occupied = new Set(
    result.results.map(row => row.preferred_time)
  );

  return TIMES.filter(time => {
    const start = minutes(time);
    const end = start + 60;

    if (
      start < minutes(schedule.start_time) ||
      end > minutes(schedule.end_time)
    ) {
      return false;
    }

    if (
      schedule.break_start &&
      schedule.break_end &&
      start < minutes(schedule.break_end) &&
      end > minutes(schedule.break_start)
    ) {
      return false;
    }

    return true;

  }).map(time => ({
    time,
    available:
      !occupied.has(time) &&
      !validateSlot(date, time)
  }));
}
