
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

// Only call this handler AFTER administrator
// authentication has been verified in worker.js.

export async function calendarAPI(request, env, url) {

  if (request.method !== "GET") {
    return json({
      error: "Method not allowed."
    }, 405);
  }

  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");

  if (!validDate(start) || !validDate(end)) {
    return json({
      error: "Invalid calendar date range."
    }, 400);
  }

  const difference = (
    new Date(end + "T00:00:00Z") -
    new Date(start + "T00:00:00Z")
  ) / 86400000;

  if (difference < 0 || difference > 41) {
    return json({
      error: "Calendar range cannot exceed 42 days."
    }, 400);
  }

  try {

    const [
      appointments,
      dentists,
      schedules,
      leaves,
      services
    ] = await env.DB.batch([

      env.DB.prepare(`
        SELECT
          a.id,
          a.full_name,
          a.service,
          a.dentist_id,
          a.preferred_date,
          a.preferred_time,
          a.status,
          COALESCE(
            d.full_name,
            'Unassigned'
          ) AS dentist_name

        FROM appointments AS a

        LEFT JOIN dentists AS d
          ON d.id = a.dentist_id

        WHERE a.preferred_date BETWEEN ? AND ?

        ORDER BY
          a.preferred_date,
          a.preferred_time,
          a.id

        LIMIT 5001

      `).bind(start, end),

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
        SELECT
          dentist_id,
          day_of_week,
          start_time,
          end_time,
          break_start,
          break_end,
          is_available
        FROM dentist_schedules
      `),

      env.DB.prepare(`
        SELECT
          dentist_id,
          unavailable_date,
          reason
        FROM dentist_unavailable_dates
        WHERE unavailable_date BETWEEN ? AND ?
        ORDER BY unavailable_date
      `).bind(start, end),

      env.DB.prepare(`
        SELECT
          dentist_id,
          service
        FROM dentist_services
      `)

    ]);

    if (appointments.results.length > 5000) {
      return json({
        error:
          "Too many calendar records. Select a shorter date range."
      }, 422);
    }

    return json({
      success: true,
      start,
      end,
      appointments: appointments.results,
      dentists: dentists.results,
      schedules: schedules.results,
      leaves: leaves.results,
      services: services.results
    });

  } catch {

    console.error("Calendar API query failed.");

    return json({
      error: "Unable to retrieve calendar data."
    }, 500);

  }
}
