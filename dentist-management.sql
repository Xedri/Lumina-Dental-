-- Apply once to the existing multi-dentist database before deploying the Worker.
ALTER TABLE dentists ADD COLUMN management_version INTEGER NOT NULL DEFAULT 0;
CREATE TABLE dentist_edit_guard (
  ok INTEGER NOT NULL CONSTRAINT dentist_edit_conflict CHECK (ok = 1)
);
