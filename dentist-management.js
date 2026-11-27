import { SERVICES, manilaNow, ELIGIBLE_SLOT_SQL, validDentistId } from "./booking-rules.js";

const clock = value => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const short = (s, max) => typeof s === "string" && s.trim().length <= max;
function validDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().startsWith(s);
}

function validate(d) {
  if (!d || !short(d.full_name, 120) || !d.full_name.trim() ||
      !short(d.specialty, 120) || !d.specialty.trim() ||
      !short(d.description, 1500) || !short(d.image_url, 1024) ||
      ![0, 1].includes(d.is_active)) return "Check the dentist’s profile fields.";
  if (d.image_url && !/^(https:\/\/[^\s]+|\/(?!\/)[^\s\\]*)$/.test(d.image_url))
    return "Use an HTTPS photo URL or a local image path.";
  if (!Array.isArray(d.services) || d.services.some(s => !SERVICES.includes(s)) ||
      new Set(d.services).size !== d.services.length || (d.is_active && !d.services.length))
    return "Select at least one service for an active dentist.";
  if (!Array.isArray(d.schedules) || d.schedules.length > 7 ||
      new Set(d.schedules.map(s => s?.day_of_week)).size !== d.schedules.length)
    return "Enter one shift per weekday.";
  for (const s of d.schedules) {
    if (!s || !Number.isInteger(s.day_of_week) || s.day_of_week < 0 || s.day_of_week > 6 ||
        !clock(s.start_time) || !clock(s.end_time) || s.start_time >= s.end_time)
      return "Each shift must end after its start time.";
    if ((s.break_start || s.break_end) && (!clock(s.break_start) || !clock(s.break_end) ||
        s.break_start >= s.break_end || s.break_start < s.start_time || s.break_end > s.end_time))
      return "Enter both break times within the shift.";
  }
  if (!Array.isArray(d.unavailable_dates) || d.unavailable_dates.length > 366 ||
      d.unavailable_dates.some(b => !b || !validDate(b.unavailable_date) || !short(b.reason, 240)) ||
      new Set(d.unavailable_dates.map(b => b.unavailable_date)).size !== d.unavailable_dates.length)
    return "Check blocked dates for invalid or duplicate entries.";
}

export async function saveDentist(request, db, url, json) {
  if (request.headers.get("Origin") !== url.origin) return json({error:"Invalid request origin."}, 403);
  const raw = await request.text();
  if (raw.length > 160000) return json({error:"Profile is too large."}, 413);
  let d;
  try { d = JSON.parse(raw); } catch { return json({error:"Invalid JSON."}, 400); }
  const problem = validate(d);
  if (problem) return json({error:problem}, 400);
  const creating = request.method === "POST";
  const id = creating ? "dentist-" + crypto.randomUUID() : d.id;
  if (!validDentistId(id) || id === "dentist-legacy" || (!creating && !Number.isSafeInteger(d.management_version)))
    return json({error:"Reload the dentist directory before editing."}, 400);

  const stmt = (sql, ...args) => db.prepare(sql).bind(...args);
  const fields = [d.full_name.trim(), d.specialty.trim(), d.description.trim(), d.image_url.trim(), d.is_active];
  const ops = creating
    ? [stmt("INSERT INTO dentists (full_name,specialty,description,image_url,is_active,id) VALUES (?,?,?,?,?,?)", ...fields, id)]
    : [stmt("INSERT INTO dentist_edit_guard SELECT EXISTS (SELECT 1 FROM dentists WHERE id=? AND management_version=?)", id, d.management_version),
       stmt("UPDATE dentists SET full_name=?,specialty=?,description=?,image_url=?,is_active=?,management_version=management_version+1 WHERE id=?", ...fields, id)];
  for (const table of ["dentist_services","dentist_schedules","dentist_unavailable_dates"])
    ops.push(stmt("DELETE FROM " + table + " WHERE dentist_id=?", id));
  for (const service of d.services)
    ops.push(stmt("INSERT INTO dentist_services (dentist_id,service) VALUES (?,?)", id, service));
  for (const s of d.schedules)
    ops.push(stmt("INSERT INTO dentist_schedules (dentist_id,day_of_week,is_available,start_time,end_time,break_start,break_end) VALUES (?,?,1,?,?,?,?)",
      id,s.day_of_week,s.start_time,s.end_time,s.break_start || null,s.break_end || null));
  for (const b of d.unavailable_dates)
    ops.push(stmt("INSERT INTO dentist_unavailable_dates (dentist_id,unavailable_date,reason) VALUES (?,?,?)", id,b.unavailable_date,b.reason.trim()));
  // Bind the shared eligibility rule to each open appointment in the transaction.
  const columns = ["a.dentist_id","a.service","CAST(strftime('%w',a.preferred_date) AS INTEGER)",
    "a.preferred_time","a.preferred_time","a.preferred_time","a.preferred_time","a.preferred_date"];
  let index = 0;
  const eligible = ELIGIBLE_SLOT_SQL.replace(/\?/g, () => columns[index++]);
  const now = manilaNow();
  ops.push(stmt(`INSERT INTO dentist_edit_guard SELECT NOT EXISTS (
    SELECT 1 FROM appointments a WHERE a.dentist_id=? AND a.status IN ('pending','rescheduled','approved')
    AND (a.preferred_date>? OR (a.preferred_date=? AND a.preferred_time>?)) AND NOT ${eligible})`,
    id,now.date,now.date,now.time));
  ops.push(stmt("DELETE FROM dentist_edit_guard"));
  try { await db.batch(ops); }
  catch (e) {
    if (/dentist_edit_conflict/i.test(String(e) + String(e.cause)))
      return json({error:"Save blocked. Refresh for newer edits, or reassign affected upcoming appointments first."},409);
    throw e;
  }
  return json({success:true,id},creating ? 201 : 200);
}
