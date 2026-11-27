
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

    // Database health check
    if (url.pathname === "/api/health") {
      try {
        await env.DB
          .prepare("SELECT id FROM appointments LIMIT 1")
          .first();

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

    // Appointment submission endpoint
    if (url.pathname === "/api/appointments") {

      if (request.method !== "POST") {
        return json({
          error: "Method not allowed"
        }, 405);
      }

      // Prototype protection:
      // Only fictional data is accepted.
      if (env.DEMO_BOOKING !== "true") {
        return json({
          error: "Appointment submissions are disabled."
        }, 503);
      }

      if (request.headers.get("Origin") !== url.origin) {
        return json({ error: "Invalid origin" }, 403);
      }

      try {
        const raw = await request.text();

        if (raw.length > 4096) {
          return json({ error: "Request too large" }, 413);
        }

        let data;
        try {
          data = JSON.parse(raw);
        } catch {
          return json({ error: "Invalid JSON" }, 400);
        }

        if (!data || typeof data !== "object") {
          return json({ error: "Invalid request" }, 400);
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

        if (
          !full_name || !email || !service ||
          !preferred_date || !preferred_time
        ) {
          return json({
            error: "Please complete all required fields."
          }, 400);
        }

        // Restrict this prototype to fictional submissions.
        if (
          !/^Demo Patient(?: [0-9]{1,6})?$/.test(full_name) ||
          !/^demo[0-9]{0,6}@example\.com$/.test(email) ||
          phone !== ""
        ) {
          return json({
            error: "Use fictional demo details only."
          }, 400);
        }

        if (
          service.length > 100 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(preferred_date) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(preferred_time)
        ) {
          return json({
            error: "Invalid appointment details."
          }, 400);
        }

        const parsedDate = new Date(
          preferred_date + "T00:00:00Z"
        );

        if (
          Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== preferred_date
        ) {
          return json({ error: "Invalid date" }, 400);
        }

        const today = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Manila",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(new Date());

        if (preferred_date < today) {
          return json({
            error: "Please select a future date."
          }, 400);
        }

        const id = crypto.randomUUID();

        await env.DB.prepare(`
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
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
        `).bind(
          id,
          full_name,
          email,
          phone,
          service,
          preferred_date,
          preferred_time
        ).run();

        return json({
          success: true,
          message: "Demo appointment request submitted.",
          appointment_id: id,
          status: "pending"
        }, 201);

      } catch (error) {
        console.error("Appointment submission failed");

        return json({
          success: false,
          error: "Unable to submit appointment."
        }, 500);
      }
    }

    // Unknown API routes
    if (url.pathname.startsWith("/api/")) {
      return json({
        error: "Endpoint not found"
      }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
