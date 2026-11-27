
import {
  SERVICES,
  manilaNow,
  validDentistId,
  validateSlot,
  ELIGIBLE_SLOT_SQL,
  FREE_SLOT_SQL,
  eligibleSlotParams,
  freeSlotParams
} from "./booking-rules.js";

// ========================================
// RESPONSE HELPERS
// ========================================

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY"
    }
  });
}

class InputError extends Error {}

function fail(message) {
  throw new InputError(message);
}

function clean(value, max = 200) {
  if (typeof value !== "string") {
    return "";
  }

  const text = value.trim();

  if (text.length > max) {
    fail("Input exceeds the allowed length.");
  }

  return text;
}

function validDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(value + "T00:00:00Z");

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function validTime(value) {
  return (
    typeof value === "string" &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  );
}

function minutes(value) {
  const [h, m] = value.split(":").map(Number);

  return h * 60 + m;
}

async function readBody(request) {
  const raw = await request.text();

  if (raw.length > 16384) {
    fail("Request is too large.");
  }

  let body;

  try {
    body = JSON.parse(raw);
  } catch {
    fail("Invalid JSON.");
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    fail("Invalid request.");
  }

  return body;
}

async function findDentist(db, id) {
  return db.prepare(`
    SELECT *
    FROM dentists
    WHERE id = ?
  `).bind(id).first();
}

// ========================================
// PROFILE VALIDATION
// ========================================

function validateProfile(body) {
  const full_name = clean(body.full_name, 100);
  const specialty = clean(body.specialty, 100);
  const description = clean(body.description, 1000);
  const image_url = clean(body.image_url, 500);

  if (!full_name || !specialty) {
    fail("Name and specialty are required.");
  }

  if (image_url) {
    let image;

    try {
      image = new URL(image_url);
    } catch {
      fail("Enter a valid image URL.");
    }

    if (
      image.protocol !== "https:" ||
      image.username ||
      image.password
    ) {
      fail("Image URLs must use HTTPS.");
    }
  }

  if (
    body.is_active !== 0 &&
    body.is_active !== 1
  ) {
    fail("Invalid active status.");
  }

  return {
    full_name,
    specialty,
    description,
    image_url: image_url || null,
    is_active: body.is_active
  };
}

// ========================================
// SCHEDULE VALIDATION
// ========================================

function validateSchedule(body) {
  const day = body.day_of_week;

  if (
    !Number.isInteger(day) ||
    day < 0 ||
    day > 6
  ) {
    fail("Invalid working day.");
  }

  if (
    body.is_available !== 0 &&
    body.is_available !== 1
  ) {
    fail("Invalid working day status.");
  }

  const start = body.start_time;
  const end = body.end_time;

  const breakStart = body.break_start || null;
  const breakEnd = body.break_end || null;

  if (
    !validTime(start) ||
    !validTime(end) ||
    minutes(end) - minutes(start) < 60
  ) {
    fail("Working hours must allow at least one hour.");
  }

  // Match the existing hourly booking system.

  if (
    !start.endsWith(":00") ||
    !end.endsWith(":00")
  ) {
    fail("Working hours must use whole-hour times.");
  }

  if (
    Boolean(breakStart) !== Boolean(breakEnd)
  ) {
    fail("Provide both break times or neither.");
  }

  if (breakStart && breakEnd) {
    if (
      !validTime(breakStart) ||
      !validTime(breakEnd) ||
      breakStart < start ||
      breakEnd > end ||
      breakStart >= breakEnd
    ) {
      fail("Invalid break hours.");
    }
  }

  return {
    day,
    start,
    end,
    breakStart,
    breakEnd,
    available: body.is_available
  };
}

// ========================================
// DENTIST DIRECTORY
// ========================================

async function listDentists(db) {
  const [dentists, services, schedules, leaves] =
    await db.batch([

      db.prepare(`
        SELECT *
        FROM dentists
        ORDER BY full_name
      `),

      db.prepare(`
        SELECT *
        FROM dentist_services
        ORDER BY service
      `),

      db.prepare(`
        SELECT *
        FROM dentist_schedules
        ORDER BY day_of_week
      `),

      db.prepare(`
        SELECT *
        FROM dentist_unavailable_dates
        ORDER BY unavailable_date
      `)

    ]);

  return dentists.results.map(dentist => ({
    ...dentist,

    services: services.results
      .filter(s => s.dentist_id === dentist.id)
      .map(s => s.service),

    schedules: schedules.results
      .filter(s => s.dentist_id === dentist.id),

    unavailable_dates: leaves.results
      .filter(l => l.dentist_id === dentist.id)
  }));
}

// ========================================
// PROTECTED MANAGEMENT ROUTES
// ========================================

// IMPORTANT:
// This handler must only be called AFTER
// worker.js verifies ADMIN_TOKEN.

export async function dentistAdminAPI(
  request,
  env,
  url
) {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;

  try {

    if (
      method !== "GET" &&
      request.headers.get("Origin") !== url.origin
    ) {
      return json({
        error: "Invalid request origin."
      }, 403);
    }

    // ========================================
    // LIST DENTISTS
    // ========================================

    if (
      path === "/api/admin/dentists" &&
      method === "GET"
    ) {
      return json({
        success: true,
        dentists: await listDentists(db)
      });
    }

    // ========================================
    // CREATE DENTIST
    // ========================================

    if (
      path === "/api/admin/dentists" &&
      method === "POST"
    ) {
      const body = await readBody(request);

      const profile = validateProfile(body);

      const id = crypto.randomUUID();

      await db.prepare(`
        INSERT INTO dentists (
          id,
          full_name,
          specialty,
          description,
          image_url,
          is_active
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(
        id,
        profile.full_name,
        profile.specialty,
        profile.description,
        profile.image_url,
        profile.is_active
      ).run();

      return json({
        success: true,
        id,
        message: "Dentist created."
      }, 201);
    }

    // ========================================
    // DENTIST-SPECIFIC ROUTES
    // ========================================

    const match = path.match(
      /^\/api\/admin\/dentists\/([a-zA-Z0-9-]{1,80})(?:\/(services|schedule|leave))?$/
    );

    if (match) {
      const id = match[1];
      const section = match[2] || "";

      if (!validDentistId(id)) {
        fail("Invalid dentist ID.");
      }

      if (id === "dentist-legacy") {
        return json({
          error: "Legacy practitioner cannot be edited."
        }, 403);
      }

      const dentist = await findDentist(db, id);

      if (!dentist) {
        return json({
          error: "Dentist not found."
        }, 404);
      }

      // ========================================
      // UPDATE PROFILE
      // ========================================

      if (!section && method === "PATCH") {

        const body = await readBody(request);
        const profile = validateProfile(body);

        await db.prepare(`
          UPDATE dentists
          SET
            full_name = ?,
            specialty = ?,
            description = ?,
            image_url = ?,
            is_active = ?
          WHERE id = ?
        `).bind(
          profile.full_name,
          profile.specialty,
          profile.description,
          profile.image_url,
          profile.is_active,
          id
        ).run();

        return json({
          success: true,
          message: "Dentist profile updated."
        });
      }

      // ========================================
      // ASSIGN SERVICES
      // ========================================

      if (
        section === "services" &&
        method === "PUT"
      ) {

        const body = await readBody(request);

        if (
          !Array.isArray(body.services) ||
          body.services.length > SERVICES.length ||
          body.services.some(
            service => !SERVICES.includes(service)
          )
        ) {
          fail("Invalid service selection.");
        }

        const selected = [
          ...new Set(body.services)
        ];

        // Delete only removed services.
        // Retained services are not deleted.

        const statements = [];

        if (selected.length === 0) {

          statements.push(
            db.prepare(`
              DELETE FROM dentist_services
              WHERE dentist_id = ?
            `).bind(id)
          );

        } else {

          const placeholders =
            selected.map(() => "?").join(",");

          statements.push(
            db.prepare(`
              DELETE FROM dentist_services
              WHERE dentist_id = ?
                AND service NOT IN (${placeholders})
            `).bind(id, ...selected)
          );

          for (const service of selected) {
            statements.push(
              db.prepare(`
                INSERT OR IGNORE INTO dentist_services (
                  dentist_id,
                  service
                )
                VALUES (?, ?)
              `).bind(id, service)
            );
          }
        }

        await db.batch(statements);

        return json({
          success: true,
          message: "Service assignments saved."
        });
      }

      // ========================================
      // UPDATE WORKING SCHEDULE
      // ========================================

      if (
        section === "schedule" &&
        method === "PUT"
      ) {
        const body = await readBody(request);

        if (
          !Array.isArray(body.schedules) ||
          body.schedules.length !== 7
        ) {
          fail("Provide all seven working days.");
        }

        const schedules = body.schedules.map(
          validateSchedule
        );

        if (
          new Set(
            schedules.map(s => s.day)
          ).size !== 7
        ) {
          fail("Duplicate working days.");
        }

        const statements = schedules.map(s =>
          db.prepare(`
            INSERT INTO dentist_schedules (
              dentist_id,
              day_of_week,
              start_time,
              end_time,
              break_start,
              break_end,
              is_available
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)

            ON CONFLICT(dentist_id, day_of_week)
            DO UPDATE SET
              start_time = excluded.start_time,
              end_time = excluded.end_time,
              break_start = excluded.break_start,
              break_end = excluded.break_end,
              is_available = excluded.is_available

          `).bind(
            id,
            s.day,
            s.start,
            s.end,
            s.breakStart,
            s.breakEnd,
            s.available
          )
        );

        // Save the entire week atomically.

        await db.batch(statements);

        return json({
          success: true,
          message: "Weekly schedule saved."
        });
      }

      // ========================================
      // ADD LEAVE DATE
      // ========================================

      if (
        section === "leave" &&
        method === "POST"
      ) {
        const body = await readBody(request);

        const date = body.unavailable_date;
        const reason = clean(body.reason, 200);

        if (
          !validDate(date) ||
          date < manilaNow().date
        ) {
          fail("Select a valid future leave date.");
        }

        await db.prepare(`
          INSERT INTO dentist_unavailable_dates (
            dentist_id,
            unavailable_date,
            reason
          )
          VALUES (?, ?, ?)
        `).bind(
          id,
          date,
          reason
        ).run();

        return json({
          success: true,
          message: "Leave date added."
        }, 201);
      }

      // ========================================
      // REMOVE LEAVE DATE
      // ========================================

      if (
        section === "leave" &&
        method === "DELETE"
      ) {

        const date = url.searchParams.get("date");

        if (!validDate(date)) {
          fail("Invalid leave date.");
        }

        const result = await db.prepare(`
          DELETE FROM dentist_unavailable_dates
          WHERE dentist_id = ?
            AND unavailable_date = ?
        `).bind(id, date).run();

        if (result.meta.changes !== 1) {
          return json({
            error: "Leave date not found."
          }, 404);
        }

        return json({
          success: true,
          message: "Leave date removed."
        });
      }
    }

    // ========================================
    // APPOINTMENT REASSIGNMENT
    // ========================================

    const reassignMatch = path.match(
      /^\/api\/admin\/appointments\/([a-f0-9-]{36})\/reassign$/i
    );

    if (
      reassignMatch &&
      method === "PATCH"
    ) {
      const body = await readBody(request);

      const id = reassignMatch[1];

      const dentistId = body.dentist_id;

      if (
        !validDentistId(dentistId) ||
        dentistId === "dentist-legacy"
      ) {
        fail("Select a valid active dentist.");
      }

      const existing = await db.prepare(`
        SELECT *
        FROM appointments
        WHERE id = ?
      `).bind(id).first();

      if (!existing) {
        return json({
          error: "Appointment not found."
        }, 404);
      }

      if (
        ![
          "pending",
          "approved",
          "rescheduled"
        ].includes(existing.status)
      ) {
        return json({
          error: "This appointment cannot be reassigned."
        }, 409);
      }

      const date = existing.preferred_date;
      const time = existing.preferred_time;
      const service = existing.service;

      const error = validateSlot(date, time);

      if (error) {
        fail(error);
      }

      const result = await db.prepare(`
        UPDATE appointments

        SET dentist_id = ?

        WHERE id = ?
          AND dentist_id IS ?
          AND status = ?
          AND preferred_date = ?
          AND preferred_time = ?
          AND service = ?

          AND ${ELIGIBLE_SLOT_SQL}

          AND ${FREE_SLOT_SQL}

          AND NOT EXISTS (
            SELECT 1
            FROM appointments AS duplicate

            WHERE duplicate.id != ?
              AND duplicate.dentist_id = ?
              AND duplicate.email = ?
              AND duplicate.service = ?
              AND duplicate.preferred_date = ?
              AND duplicate.preferred_time = ?

              AND duplicate.status IN (
                'pending',
                'approved',
                'rescheduled'
              )
          )

      `).bind(
        dentistId,
        id,
        existing.dentist_id,
        existing.status,
        date,
        time,
        service,

        ...eligibleSlotParams(
          dentistId,
          service,
          date,
          time
        ),

        ...freeSlotParams(
          dentistId,
          date,
          time,
          id
        ),

        id,
        dentistId,
        existing.email,
        service,
        date,
        time

      ).run();

      if (result.meta.changes !== 1) {
        return json({
          error:
            "The dentist is unavailable, does not provide this service, has a conflicting booking, or the appointment has changed."
        }, 409);
      }

      return json({
        success: true,
        message: "Appointment reassigned.",
        dentist_id: dentistId,
        status: existing.status
      });
    }

    return json({
      error: "Management endpoint not found."
    }, 404);

  } catch (error) {

    if (error instanceof InputError) {
      return json({
        error: error.message
      }, 400);
    }

    const message = String(
      error?.message || error
    );

    if (message.includes("BOOKING_CONFLICT")) {
      return json({
        error:
          "This change conflicts with an approved appointment. Reassign, reschedule or cancel the affected appointment first."
      }, 409);
    }

    if (/UNIQUE constraint failed/i.test(message)) {
      return json({
        error:
          "A duplicate record or conflicting booking already exists."
      }, 409);
    }

    console.error("Dentist management operation failed.");

    return json({
      error: "Unable to complete management operation."
    }, 500);
  }
}
