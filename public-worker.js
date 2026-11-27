
import {
  SERVICES,
  validateDate,
  validateSlot,
  getAvailableSlots,
  manilaNow,
  maximumDate
} from "./booking-rules.js";

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // ========================================
    // DATABASE HEALTH
    // ========================================

    if (url.pathname === "/api/health") {
      try {
        await env.DB.prepare(`
          SELECT id
          FROM appointments
          LIMIT 1
        `).first();

        return json({
          success: true,
          website: "Lumina Dental Studio",
          database: "Connected"
        });

      } catch {
        return json({
          success: false,
          database: "Connection failed"
        }, 500);
      }
    }

    // ========================================
    // GET AVAILABLE APPOINTMENT TIMES
    // ========================================

    if (url.pathname === "/api/availability") {
      if (request.method !== "GET") {
        return json({
          error: "Method not allowed."
        }, 405);
      }

      if (env.DEMO_BOOKING !== "true") {
        return json({
          error: "Demo bookings are disabled."
        }, 503);
      }

      const date = url.searchParams.get("date");

      const error = validateDate(date);

      if (error) {
        return json({ error }, 400);
      }

      try {
        const slots = await getAvailableSlots(
          env.DB,
          date
        );

        return json({
          success: true,
          date,
          today: manilaNow().date,
          maximum_date: maximumDate(),
          slots
        });

      } catch {
        return json({
          error: "Unable to retrieve availability."
        }, 500);
      }
    }

    // ========================================
    // SUBMIT APPOINTMENT REQUEST
    // ========================================

    if (url.pathname === "/api/appointments") {
      if (request.method !== "POST") {
        return json({
          error: "Method not allowed."
        }, 405);
      }

      if (env.DEMO_BOOKING !== "true") {
        return json({
          error: "Appointment submissions are disabled."
        }, 503);
      }

      if (
        request.headers.get("Origin") !== url.origin
      ) {
        return json({
          error: "Invalid request origin."
        }, 403);
      }

      try {
        const raw = await request.text();

        if (raw.length > 4096) {
          return json({
            error: "Request too large."
          }, 413);
        }

        let data;

        try {
          data = JSON.parse(raw);
        } catch {
          return json({
            error: "Invalid JSON."
          }, 400);
        }

        if (!data || typeof data !== "object") {
          return json({
            error: "Invalid request."
          }, 400);
        }

        const read = key =>
          typeof data[key] === "string"
            ? data[key].trim()
            : "";

        const full_name = read("full_name");
        const email = read("email");
        const phone = read("phone");
        const service = read("service");
        const preferred_date = read("preferred_date");
        const preferred_time = read("preferred_time");

        // Demo information only.

        if (
          !/^Demo Patient(?: [0-9]{1,6})?$/.test(full_name) ||
          !/^demo[0-9]{0,6}@example\.com$/.test(email) ||
          phone !== ""
        ) {
          return json({
            error: "Use fictional demonstration details only."
          }, 400);
        }

        if (!SERVICES.includes(service)) {
          return json({
            error: "Invalid dental service."
          }, 400);
        }

        const error = validateSlot(
          preferred_date,
          preferred_time
        );

        if (error) {
          return json({ error }, 400);
        }

        const id = crypto.randomUUID();

        // Insert only if the slot is still available
        // and the same active request does not exist.

        const result = await env.DB.prepare(`
          INSERT INTO appointments (
            id,
            full_name,
            email,
            phone,
            service,
            preferred_date,
            preferred_time,
            status
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, 'pending'
          WHERE NOT EXISTS (
            SELECT 1
            FROM appointments
            WHERE preferred_date = ?
              AND preferred_time = ?
              AND status = 'approved'
          )
          AND NOT EXISTS (
            SELECT 1
            FROM appointments
            WHERE email = ?
              AND service = ?
              AND preferred_date = ?
              AND preferred_time = ?
              AND status IN (
                'pending',
                'approved',
                'rescheduled'
              )
          )
        `).bind(
          id,
          full_name,
          email,
          phone,
          service,
          preferred_date,
          preferred_time,

          preferred_date,
          preferred_time,

          email,
          service,
          preferred_date,
          preferred_time
        ).run();

        if (result.meta.changes !== 1) {
          return json({
            error:
              "This time is already booked or an identical active request exists. Please choose another time."
          }, 409);
        }

        return json({
          success: true,
          message: "Appointment request submitted.",
          appointment_id: id,
          status: "pending"
        }, 201);

      } catch {
        console.error("Appointment submission failed.");

        return json({
          error: "Unable to submit appointment."
        }, 500);
      }
    }

    // ========================================
    // UNKNOWN API ROUTE
    // ========================================

    if (url.pathname.startsWith("/api/")) {
      return json({
        error: "Endpoint not found."
      }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
