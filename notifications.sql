-- Safe to apply again. Existing appointment records are preserved.
CREATE TABLE IF NOT EXISTS notification_queue (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  appointment_status TEXT NOT NULL,
  dentist_id TEXT,
  preferred_date TEXT NOT NULL,
  preferred_time TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK(state IN ('queued','processing','previewed','accepted','failed','skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  next_attempt INTEGER NOT NULL DEFAULT (unixepoch()),
  first_attempt INTEGER,
  lease_until INTEGER,
  claim_token TEXT,
  provider_id TEXT,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS notification_due ON notification_queue(state,next_attempt);
CREATE INDEX IF NOT EXISTS notification_appointment ON notification_queue(appointment_id);

CREATE TRIGGER IF NOT EXISTS lumina_booking_notification
AFTER INSERT ON appointments
BEGIN
  INSERT INTO notification_queue(id,appointment_id,kind,appointment_status,dentist_id,preferred_date,preferred_time)
  VALUES(lower(hex(randomblob(16))),NEW.id,'request',NEW.status,NEW.dentist_id,NEW.preferred_date,NEW.preferred_time);
END;
CREATE TRIGGER IF NOT EXISTS lumina_status_notification
AFTER UPDATE OF status,dentist_id,preferred_date,preferred_time ON appointments
WHEN OLD.status IS NOT NEW.status OR OLD.dentist_id IS NOT NEW.dentist_id
  OR OLD.preferred_date IS NOT NEW.preferred_date OR OLD.preferred_time IS NOT NEW.preferred_time
BEGIN
  INSERT INTO notification_queue(id,appointment_id,kind,appointment_status,dentist_id,preferred_date,preferred_time)
  VALUES(lower(hex(randomblob(16))),NEW.id,'update',NEW.status,NEW.dentist_id,NEW.preferred_date,NEW.preferred_time);
END;
