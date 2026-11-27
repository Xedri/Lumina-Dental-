
import publicWorker from "./public-worker.js";

const services = [
  "Preventive care",
  "Cosmetic dentistry",
  "Orthodontics",
  "Restorative care",
  "Children’s dentistry",
  "Dental consultation"
];

const times = [
  "09:00", "10:00", "11:00",
  "13:00", "14:00", "15:00",
  "16:00", "17:00"
];

const statuses = [
  "pending",
  "approved",
  "declined",
  "rescheduled",
  "completed",
  "cancelled"
];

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
// DATE VALIDATION
// ========================================

function todayManila() {
  const parts = new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
  ).formatToParts(new Date());

  const get = type =>
    parts.find(p => p.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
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

  // Verify administrator credential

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
  // UPDATE APPOINTMENT
  // ========================================

  const match = url.pathname.match(
    /^\/api\/admin\/appointments\/([a-f0-9-]{36})$/i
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

    if (!body || typeof body !== "object") {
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

    if (
      !transitions[existing.status]?.includes(status)
    ) {
      return json({
        error: "This status change is not allowed."
      }, 409);
    }

    let date = existing.preferred_date;
    let time = existing.preferred_time;

    if (status === "rescheduled") {

      date = body.preferred_date;
      time = body.preferred_time;

      if (
        !validDate(date) ||
        date < todayManila() ||
        !times.includes(time)
      ) {
        return json({
          error: "Invalid rescheduling date or time."
        }, 400);
      }
    }

    if (
      status === "approved" &&
      date < todayManila()
    ) {
      return json({
        error: "Cannot approve a past appointment."
      }, 400);
    }

    // Compare existing values to avoid overwriting
    // a simultaneous administrator update.

    const result = await env.DB.prepare(`
      UPDATE appointments
      SET
        status = ?,
        preferred_date = ?,
        preferred_time = ?
      WHERE id = ?
        AND status = ?
        AND preferred_date = ?
        AND preferred_time = ?
    `).bind(
      status,
      date,
      time,
      id,
      existing.status,
      existing.preferred_date,
      existing.preferred_time
    ).run();

    if (result.meta.changes !== 1) {
      return json({
        error: "Appointment changed. Refresh and retry."
      }, 409);
    }

    return json({
      success: true,
      message: "Appointment updated.",
      id,
      status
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
  async fetch(request, env, ctx) {

    const url = new URL(request.url);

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

    // Preserve the existing website and public API.

    return publicWorker.fetch(
      request,
      env,
      ctx
    );
  }
};
