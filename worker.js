
import publicWorker from "./public-worker.js";

import {
  dentistAdminAPI
} from "./dentist-admin.js";

import { calendarAPI } from "./calendar-api.js";
import { saveDentist } from "./dentist-management.js";
import { notificationAPI, processNotifications } from "./notification-worker.js";

import {
  validateSlot,
  validDentistId,
  dentistSlotAllowed,
  slotIsBooked,
  manilaNow,
  ELIGIBLE_SLOT_SQL,
  FREE_SLOT_SQL,
  eligibleSlotParams,
  freeSlotParams
} from "./booking-rules.js";

const statuses = [
  "pending",
  "approved",
  "declined",
  "rescheduled",
  "completed",
  "cancelled"
];

const transitions = {
  pending: [
    "approved",
    "declined",
    "rescheduled",
    "cancelled"
  ],

  approved: [
    "completed",
    "rescheduled",
    "cancelled"
  ],

  rescheduled: [
    "approved",
    "declined",
    "rescheduled",
    "cancelled"
  ],

  declined: [],
  completed: [],
  cancelled: []
};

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

// ========================================
// ADMIN AUTHENTICATION
// ========================================

async function isAuthorized(request, env) {
  const secret = env.ADMIN_TOKEN;

  if (
    typeof secret !== "string" ||
    !/^[a-f0-9]{64}$/.test(secret)
  ) {
    return false;
  }

  const header =
    request.headers.get("Authorization") || "";

  const match = header.match(
    /^Bearer ([a-f0-9]{64})$/
  );

  if (!match) return false;

  const encoder = new TextEncoder();

  const [expected, received] = await Promise.all([
    crypto.subtle.digest(
      "SHA-256",
      encoder.encode(secret)
    ),

    crypto.subtle.digest(
      "SHA-256",
      encoder.encode(match[1])
    )
  ]);

  return crypto.subtle.timingSafeEqual(
    expected,
    received
  );
}

// ========================================
// PROTECTED ADMIN API
// ========================================

async function adminAPI(request, env, url) {

  if (env.DEMO_BOOKING !== "true") {
    return json({
      error: "Demo dashboard is disabled."
    }, 503);
  }

  if (!(await isAuthorized(request, env))) {
    return json({
      error: "Unauthorized administrator access."
    }, 401);
  }


  // ========================================
// PROTECTED INTERACTIVE CALENDAR
// ========================================

if (url.pathname === "/api/admin/calendar") {
  return calendarAPI(request, env, url);
}
  if (url.pathname === "/api/admin/notifications") {
    return notificationAPI(request, env, url);
  }
  if (url.pathname === "/api/admin/dentists" &&
      ["POST", "PUT"].includes(request.method)) {
    // The combined editor saves profile, services, shifts and blocked dates atomically.
    // Preserve the legacy profile-only POST for the older dentist dashboard.
    if (request.method === "PUT" ||
        Array.isArray((await request.clone().json().catch(() => null))?.services)) {
      return saveDentist(request, env.DB, url, json);
    }
  }
  // ========================================
  // DENTIST MANAGEMENT MODULE
  // ========================================

  if (
    url.pathname === "/api/admin/dentists" ||

    url.pathname.startsWith(
      "/api/admin/dentists/"
    ) ||

    /^\/api\/admin\/appointments\/[a-f0-9-]{36}\/reassign$/i
      .test(url.pathname)
  ) {

    return dentistAdminAPI(
      request,
      env,
      url
    );
  }

  // ========================================
  // ADMIN SESSION
  // ========================================

  if (
    url.pathname === "/api/admin/session" &&
    request.method === "GET"
  ) {
    return json({
      success: true,
      role: "administrator"
    });
  }

  // ========================================
  // APPOINTMENT LIST
  // ========================================

  if (
    url.pathname === "/api/admin/appointments" &&
    request.method === "GET"
  ) {
    const result = await env.DB.prepare(`
      SELECT
        a.id,
        a.full_name,
        a.email,
        a.service,
        a.dentist_id,

        COALESCE(
          d.full_name,
          'Unassigned'
        ) AS dentist_name,

        a.preferred_date,
        a.preferred_time,
        a.status,
        a.created_at

      FROM appointments AS a

      LEFT JOIN dentists AS d
        ON d.id = a.dentist_id

      ORDER BY a.created_at DESC

      LIMIT 500
    `).all();

    return json({
      success: true,
      appointments: result.results
    });
  }

  // ========================================
  // DASHBOARD STATISTICS
  // ========================================

  if (
    url.pathname === "/api/admin/stats" &&
    request.method === "GET"
  ) {

    const result = await env.DB.prepare(`
      SELECT status, COUNT(*) AS total
      FROM appointments
      GROUP BY status
    `).all();

    const stats = {
      total: 0,
      pending: 0,
      approved: 0,
      declined: 0,
      rescheduled: 0,
      completed: 0,
      cancelled: 0
    };

    for (const row of result.results) {
      if (statuses.includes(row.status)) {
        stats[row.status] = Number(row.total);
        stats.total += Number(row.total);
      }
    }

    return json({
      success: true,
      stats
    });
  }

  // ========================================
  // DAILY SCHEDULE
  // ========================================

  if (
    url.pathname === "/api/admin/schedule" &&
    request.method === "GET"
  ) {

    const date = url.searchParams.get("date");

    if (
      !date ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      return json({
        error: "Invalid date."
      }, 400);
    }

    const parsed = new Date(
      date + "T00:00:00Z"
    );

    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date
    ) {
      return json({
        error: "Invalid date."
      }, 400);
    }

    const [dentists, schedules, appointments, blocked] =
      await env.DB.batch([

        env.DB.prepare(`
          SELECT
            id,
            full_name,
            specialty,
            is_active
          FROM dentists
          ORDER BY full_name
        `),

        env.DB.prepare(`
          SELECT *
          FROM dentist_schedules
          WHERE day_of_week = ?
            AND is_available = 1
        `).bind(parsed.getUTCDay()),

        env.DB.prepare(`
          SELECT
            a.*,
            d.full_name AS dentist_name
          FROM appointments AS a
          LEFT JOIN dentists AS d
            ON d.id = a.dentist_id
          WHERE a.preferred_date = ?
          ORDER BY a.preferred_time
        `).bind(date),

        env.DB.prepare(`
          SELECT dentist_id, reason
          FROM dentist_unavailable_dates
          WHERE unavailable_date = ?
        `).bind(date)

      ]);

    return json({
      success: true,
      date,
      dentists: dentists.results,
      schedules: schedules.results,
      appointments: appointments.results,
      unavailable_dates: blocked.results
    });
  }

  // ========================================
  // UPDATE APPOINTMENT
  // ========================================

  const match = url.pathname.match(
    /^\/api\/admin\/appointments\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i
  );

  if (match && request.method === "PATCH") {

    if (
      request.headers.get("Origin") !== url.origin
    ) {
      return json({
        error: "Invalid request origin."
      }, 403);
    }

    const raw = await request.text();

    if (raw.length > 4096) {
      return json({
        error: "Request too large."
      }, 413);
    }

    let body;

    try {
      body = JSON.parse(raw);
    } catch {
      return json({
        error: "Invalid JSON."
      }, 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return json({
        error: "Invalid request."
      }, 400);
    }

    const id = match[1];

    const existing = await env.DB.prepare(`
      SELECT *
      FROM appointments
      WHERE id = ?
    `).bind(id).first();

    if (!existing) {
      return json({
        error: "Appointment not found."
      }, 404);
    }

    const status = body.status;

    if (!statuses.includes(status)) {
      return json({
        error: "Invalid appointment status."
      }, 400);
    }

    if (
      !transitions[existing.status]?.includes(status)
    ) {
      return json({
        error: "This status change is not allowed."
      }, 409);
    }

    let date = existing.preferred_date;

    let time = existing.preferred_time;

    let dentistId = existing.dentist_id;

    // Prevent premature completion.

    if (status === "completed") {
      const now = manilaNow();

      const appointmentEnd = new Date(
        date + "T" + time + ":00+08:00"
      ).getTime() + 3600000;

      const currentTime = new Date(
        now.date + "T" + now.time + ":00+08:00"
      ).getTime();

      if (
        !Number.isFinite(appointmentEnd) ||
        appointmentEnd > currentTime
      ) {
        return json({
          error: "The appointment has not finished yet."
        }, 409);
      }
    }

    if (status === "rescheduled") {
      date = body.preferred_date;
      time = body.preferred_time;
    }

    const requiresAvailability =
      status === "approved" ||
      status === "rescheduled";

    if (requiresAvailability) {

      if (body.dentist_id !== undefined) {
        dentistId = body.dentist_id;
      }

      if (
        !validDentistId(dentistId) ||
        dentistId === "dentist-legacy"
      ) {
        return json({
          error: "Assign an active dentist first."
        }, 400);
      }

      const error = validateSlot(date, time);

      if (error) {
        return json({ error }, 400);
      }

      const eligible = await dentistSlotAllowed(
        env.DB,
        dentistId,
        existing.service,
        date,
        time
      );

      if (!eligible) {
        return json({
          error:
            "Dentist unavailable or not assigned to this service."
        }, 409);
      }

      const booked = await slotIsBooked(
        env.DB,
        dentistId,
        date,
        time,
        id
      );

      if (booked) {
        return json({
          error: "The dentist's time slot is occupied."
        }, 409);
      }
    }

    const availabilitySQL = requiresAvailability
      ? `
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
      `
      : "";

    const availabilityParams =
      requiresAvailability
        ? [
            ...eligibleSlotParams(
              dentistId,
              existing.service,
              date,
              time
            ),

            ...freeSlotParams(
              dentistId,
              date,
              time,
              id
            ),

            // Only check identical requests
            // belonging to a different record.
            // See approval policy below.

            id,
            dentistId,
            existing.email,
            existing.service,
            date,
            time
          ]
        : [];

    let result;

    try {

      result = await env.DB.prepare(`
        UPDATE appointments
        SET
          status = ?,
          dentist_id = ?,
          preferred_date = ?,
          preferred_time = ?

        WHERE id = ?
          AND status = ?
          AND dentist_id IS ?
          AND preferred_date = ?
          AND preferred_time = ?
          AND service = ?

          ${availabilitySQL}

      `).bind(
        status,
        dentistId,
        date,
        time,

        id,
        existing.status,
        existing.dentist_id,
        existing.preferred_date,
        existing.preferred_time,
        existing.service,

        ...availabilityParams

      ).run();

    } catch (error) {

      if (
        /UNIQUE constraint failed/i.test(
          String(error?.message || error)
        )
      ) {
        return json({
          error: "This appointment slot is already reserved."
        }, 409);
      }

      throw error;
    }

    if (result.meta.changes !== 1) {
      return json({
        error:
          "The appointment or its availability changed. Refresh and try again."
      }, 409);
    }

    return json({
      success: true,
      message: "Appointment updated.",
      id,
      status,
      dentist_id: dentistId,
      preferred_date: date,
      preferred_time: time
    });
  }

  return json({
    error: "Admin endpoint not found."
  }, 404);
}

// ========================================
// MAIN WORKER
// ========================================

export default {

  async scheduled(controller, env) {
    await processNotifications(env);
  },

  async fetch(request, env, ctx) {

    const url = new URL(request.url);
    if (url.pathname === "/googlea47510c5a24824ef.html") {
      url.pathname = "/googlea47510c5a24824ef";
      return env.ASSETS.fetch(new Request(url, request));
    }

    if (
      url.pathname === "/api/admin" ||
      url.pathname.startsWith("/api/admin/")
    ) {

      try {

        return await adminAPI(
          request,
          env,
          url
        );

      } catch {

        console.error("Admin operation failed.");

        return json({
          error: "Unable to complete admin operation."
        }, 500);
      }
    }

    return publicWorker.fetch(
      request,
      env,
      ctx
    );
  }
};
