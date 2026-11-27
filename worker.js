
import publicWorker from "./public-worker.js";

import {
  validateSlot,
  slotIsBooked
} from "./booking-rules.js";

// ========================================
// APPOINTMENT STATUSES
// ========================================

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

// ========================================
// JSON RESPONSE HELPER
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

  if (!match) {
    return false;
  }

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

  // Only allow demonstration mode.

  if (env.DEMO_BOOKING !== "true") {

    return json({
      error: "Demo dashboard is disabled."
    }, 503);

  }

  // Verify administrator credentials.

  if (!(await isAuthorized(request, env))) {

    return json({
      error: "Unauthorized administrator access."
    }, 401);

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
  // FETCH APPOINTMENTS
  // ========================================

  if (
    url.pathname === "/api/admin/appointments" &&
    request.method === "GET"
  ) {

    const result = await env.DB.prepare(`
      SELECT
        id,
        full_name,
        email,
        service,
        preferred_date,
        preferred_time,
        status,
        created_at
      FROM appointments
      ORDER BY created_at DESC
      LIMIT 500
    `).all();

    return json({
      success: true,
      appointments: result.results
    });

  }

  // ========================================
  // APPOINTMENT STATISTICS
  // ========================================

  if (
    url.pathname === "/api/admin/stats" &&
    request.method === "GET"
  ) {

    const result = await env.DB.prepare(`
      SELECT
        status,
        COUNT(*) AS total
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
  // UPDATE APPOINTMENT ROUTE
  // ========================================

  const match = url.pathname.match(
    /^\/api\/admin\/appointments\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i
  );

  if (match && request.method === "PATCH") {

    // ========================================
    // REQUEST SECURITY
    // ========================================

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

    // ========================================
    // FIND EXISTING APPOINTMENT
    // ========================================

    const existing = await env.DB.prepare(`
      SELECT
        id,
        status,
        preferred_date,
        preferred_time
      FROM appointments
      WHERE id = ?
    `).bind(id).first();

    if (!existing) {

      return json({
        error: "Appointment not found."
      }, 404);

    }

    const status = body.status;

    // ========================================
    // VALIDATE STATUS
    // ========================================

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

    // ========================================
    // PREPARE APPOINTMENT SCHEDULE
    // ========================================

    let date = existing.preferred_date;

    let time = existing.preferred_time;

    if (status === "rescheduled") {

      date = body.preferred_date;

      time = body.preferred_time;

    }

    // ========================================
    // APPOINTMENT AVAILABILITY VALIDATION
    // ========================================

    if (
      status === "approved" ||
      status === "rescheduled"
    ) {

      // Validate clinic operating days,
      // appointment hours, booking window
      // and past appointment times.

      const error = validateSlot(date, time);

      if (error) {

        return json({
          error
        }, 400);

      }

      // Check whether another approved
      // appointment already occupies the slot.

      const booked = await slotIsBooked(
        env.DB,
        date,
        time,
        id
      );

      if (booked) {

        return json({
          error:
            "This time slot is already occupied. Please choose another appointment time."
        }, 409);

      }

    }

    // ========================================
    // ATOMIC DATABASE UPDATE
    // ========================================

    let result;

    try {

      result = await env.DB.prepare(`
        UPDATE appointments
        SET
          status = ?,
          preferred_date = ?,
          preferred_time = ?
        WHERE id = ?

          AND status = ?
          AND preferred_date = ?
          AND preferred_time = ?

          AND (
            ? NOT IN ('approved', 'rescheduled')

            OR NOT EXISTS (

              SELECT 1
              FROM appointments AS occupied

              WHERE occupied.preferred_date = ?
                AND occupied.preferred_time = ?
                AND occupied.status = 'approved'
                AND occupied.id != ?

            )
          )

      `).bind(

        // New appointment values

        status,
        date,
        time,

        // Appointment reference

        id,

        // Verify existing record has not changed

        existing.status,
        existing.preferred_date,
        existing.preferred_time,

        // Final availability check

        status,
        date,
        time,
        id

      ).run();

    } catch (error) {

      // Handle database unique-index violations.

      const message = String(
        error?.message || error
      );

      if (
        /UNIQUE constraint failed/i.test(message)
      ) {

        return json({
          error:
            "This appointment slot has already been reserved. Please select another time."
        }, 409);

      }

      throw error;

    }

    // ========================================
    // VERIFY SUCCESSFUL UPDATE
    // ========================================

    if (result.meta.changes !== 1) {

      return json({
        error:
          "The appointment or its availability has changed. Refresh and try again."
      }, 409);

    }

    return json({
      success: true,
      message: "Appointment updated successfully.",
      id,
      status,
      preferred_date: date,
      preferred_time: time
    });

  }

  // ========================================
  // UNKNOWN ADMIN ENDPOINT
  // ========================================

  return json({
    error: "Admin endpoint not found."
  }, 404);

}

// ========================================
// MAIN CLOUDFLARE WORKER
// ========================================

export default {

  async fetch(request, env, ctx) {

    const url = new URL(request.url);

    // Route protected administrator requests
    // to the admin API.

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

      } catch (error) {

        console.error(
          "Admin operation failed."
        );

        return json({
          error:
            "Unable to complete admin operation."
        }, 500);

      }

    }

    // Preserve the existing public website,
    // health endpoint, availability endpoint
    // and appointment submission API.

    return publicWorker.fetch(
      request,
      env,
      ctx
    );

  }

};
