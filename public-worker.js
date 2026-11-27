
import {
  SERVICES,
  validateDate,
  validateSlot,
  validDentistId,
  getDentists,
  getAvailableSlots,
  manilaNow,
  maximumDate,
  ELIGIBLE_SLOT_SQL,
  FREE_SLOT_SQL,
  eligibleSlotParams,
  freeSlotParams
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
          SELECT id FROM appointments LIMIT 1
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

    try {

      // ========================================
      // PUBLIC DENTIST DIRECTORY
      // ========================================

      if (url.pathname === "/api/dentists") {

        if (request.method !== "GET") {
          return json({
            error: "Method not allowed."
          }, 405);
        }

        const service =
          url.searchParams.get("service") || "";

        if (
          service &&
          !SERVICES.includes(service)
        ) {
          return json({
            error: "Invalid dental service."
          }, 400);
        }

        const dentists = await getDentists(
          env.DB,
          service
        );

        return json({
          success: true,
          dentists
        });
      }

      // ========================================
      // DENTIST-SPECIFIC AVAILABILITY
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

        const dentistId =
          url.searchParams.get("dentist_id");

        const service =
          url.searchParams.get("service");

        const error = validateDate(date);

        if (error) {
          return json({ error }, 400);
        }

        if (
          !validDentistId(dentistId) ||
          !SERVICES.includes(service)
        ) {
          return json({
            error: "Select a valid dentist and service."
          }, 400);
        }

        const dentist = await env.DB.prepare(`
          SELECT d.id
          FROM dentists AS d
          JOIN dentist_services AS ds
            ON ds.dentist_id = d.id
          WHERE d.id = ?
            AND d.is_active = 1
            AND ds.service = ?
        `).bind(dentistId, service).first();

        if (!dentist) {
          return json({
            error: "Dentist unavailable for this service."
          }, 404);
        }

        const slots = await getAvailableSlots(
          env.DB,
          dentistId,
          service,
          date
        );

        return json({
          success: true,
          dentist_id: dentistId,
          service,
          date,
          today: manilaNow().date,
          maximum_date: maximumDate(),
          slots
        });
      }

      // ========================================
      // SUBMIT APPOINTMENT
      // ========================================

      if (url.pathname === "/api/appointments") {

        if (request.method !== "POST") {
          return json({
            error: "Method not allowed."
          }, 405);
        }

        if (env.DEMO_BOOKING !== "true") {
          return json({
            error: "Demo bookings are disabled."
          }, 503);
        }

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

        let data;

        try {
          data = JSON.parse(raw);
        } catch {
          return json({
            error: "Invalid JSON."
          }, 400);
        }

        if (
          !data ||
          typeof data !== "object" ||
          Array.isArray(data)
        ) {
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
        const dentistId = read("dentist_id");
        const date = read("preferred_date");
        const time = read("preferred_time");

        // Fictional information only.

        if (
          !/^Demo Patient(?: [0-9]{1,6})?$/.test(full_name) ||
          !/^demo[0-9]{0,6}@example\.com$/.test(email) ||
          phone !== ""
        ) {
          return json({
            error: "Use fictional demo information only."
          }, 400);
        }

        if (
          !SERVICES.includes(service) ||
          !validDentistId(dentistId)
        ) {
          return json({
            error: "Invalid dentist or dental service."
          }, 400);
        }

        const error = validateSlot(date, time);

        if (error) {
          return json({ error }, 400);
        }

        const id = crypto.randomUUID();

        // Atomic submission:
        // 1. Check dentist eligibility.
        // 2. Check operating schedule.
        // 3. Check unavailable dates.
        // 4. Check approved appointments.
        // 5. Reject identical active requests.

        const result = await env.DB.prepare(`
          INSERT INTO appointments (
            id,
            full_name,
            email,
            phone,
            service,
            dentist_id,
            preferred_date,
            preferred_time,
            status
          )

          SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending'

          WHERE ${ELIGIBLE_SLOT_SQL}

          AND ${FREE_SLOT_SQL}

          AND NOT EXISTS (
            SELECT 1
            FROM appointments
            WHERE email = ?
              AND dentist_id = ?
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
          dentistId,
          date,
          time,

          ...eligibleSlotParams(
            dentistId,
            service,
            date,
            time
          ),

          ...freeSlotParams(
            dentistId,
            date,
            time
          ),

          email,
          dentistId,
          service,
          date,
          time

        ).run();

        if (result.meta.changes !== 1) {
          return json({
            error:
              "This appointment is unavailable or an identical active request already exists."
          }, 409);
        }

        return json({
          success: true,
          message: "Appointment request submitted.",
          appointment_id: id,
          dentist_id: dentistId,
          status: "pending"
        }, 201);
      }

      // ========================================
      // UNKNOWN PUBLIC API
      // ========================================

      if (url.pathname.startsWith("/api/")) {
        return json({
          error: "Endpoint not found."
        }, 404);
      }

    } catch {
      console.error("Public API operation failed.");

      return json({
        error: "Unable to complete request."
      }, 500);
    }

    return env.ASSETS.fetch(request);
  }
};
