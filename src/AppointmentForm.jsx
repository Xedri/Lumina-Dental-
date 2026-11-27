
import React, {
  useState,
  useEffect,
  useRef
} from "react";

const services = [
  "Preventive care",
  "Cosmetic dentistry",
  "Orthodontics",
  "Restorative care",
  "Children’s dentistry",
  "Dental consultation"
];

// ========================================
// DATE HELPERS
// ========================================

function getToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const get = type =>
    parts.find(p => p.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function getMaximumDate() {
  const date = new Date(
    getToday() + "T00:00:00Z"
  );

  date.setUTCDate(date.getUTCDate() + 60);

  return date.toISOString().slice(0, 10);
}

function formatTime(time) {
  const [hour, minute] = time.split(":").map(Number);

  return `${hour % 12 || 12}:${String(minute)
    .padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

// ========================================
// INITIAL APPOINTMENT FORM
// ========================================

function initialForm() {
  const selected = new URLSearchParams(
    window.location.search
  ).get("service");

  return {
    full_name: "Demo Patient",
    email: "demo@example.com",
    phone: "",
    service: services.includes(selected)
      ? selected
      : "",
    dentist_id: "",
    preferred_date: "",
    preferred_time: ""
  };
}

// ========================================
// API RESPONSE HANDLER
// ========================================

async function readResponse(response) {
  const type =
    response.headers.get("content-type") || "";

  if (!type.includes("application/json")) {
    throw new Error(
      "API unavailable. Use the live Cloudflare website."
    );
  }

  const data = await response.json();

  if (!response.ok || !data.success) {
    const error = new Error(
      data.error || "Request failed."
    );

    error.status = response.status;

    throw error;
  }

  return data;
}

export default function AppointmentForm() {

  const [form, setForm] = useState(initialForm);

  const [dentists, setDentists] = useState([]);

  const [slots, setSlots] = useState([]);

  const [loadingDentists, setLoadingDentists] =
    useState(false);

  const [checking, setChecking] = useState(false);

  const [loading, setLoading] = useState(false);

  const [dentistError, setDentistError] =
    useState("");

  const [availabilityError, setAvailabilityError] =
    useState("");

  const [error, setError] = useState("");

  const [result, setResult] = useState(null);

  const [refresh, setRefresh] = useState(0);

  const submitting = useRef(false);

  const selectedDentist = dentists.find(
    dentist => dentist.id === form.dentist_id
  );

  // ========================================
  // FETCH ELIGIBLE DENTISTS
  // ========================================

  useEffect(() => {
    const controller = new AbortController();

    setDentists([]);
    setDentistError("");

    if (!form.service) {
      setLoadingDentists(false);
      return;
    }

    setLoadingDentists(true);

    async function loadDentists() {
      try {

        const response = await fetch(
          "/api/dentists?service=" +
          encodeURIComponent(form.service),
          {
            signal: controller.signal,
            cache: "no-store"
          }
        );

        const data = await readResponse(response);

        if (!controller.signal.aborted) {
          setDentists(data.dentists);
        }

      } catch (err) {
        if (!controller.signal.aborted) {
          setDentistError(err.message);
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoadingDentists(false);
        }
      }
    }

    loadDentists();

    return () => controller.abort();

  }, [form.service]);

  // ========================================
  // FETCH DENTIST AVAILABILITY
  // ========================================

  useEffect(() => {
    const controller = new AbortController();

    setSlots([]);
    setAvailabilityError("");

    if (
      !form.service ||
      !form.dentist_id ||
      !form.preferred_date
    ) {
      setChecking(false);
      return;
    }

    setChecking(true);

    async function loadSlots() {
      try {

        const params = new URLSearchParams({
          service: form.service,
          dentist_id: form.dentist_id,
          date: form.preferred_date
        });

        const response = await fetch(
          "/api/availability?" + params.toString(),
          {
            signal: controller.signal,
            cache: "no-store"
          }
        );

        const data = await readResponse(response);

        if (!controller.signal.aborted) {
          setSlots(data.slots);
        }

      } catch (err) {
        if (!controller.signal.aborted) {
          setAvailabilityError(err.message);
        }

      } finally {
        if (!controller.signal.aborted) {
          setChecking(false);
        }
      }
    }

    loadSlots();

    return () => controller.abort();

  }, [
    form.service,
    form.dentist_id,
    form.preferred_date,
    refresh
  ]);

  // ========================================
  // HANDLE SERVICE SELECTION
  // ========================================

  function changeService(event) {
    setDentists([]);
    setSlots([]);
    setError("");
    setDentistError("");
    setAvailabilityError("");

    setForm(previous => ({
      ...previous,
      service: event.target.value,
      dentist_id: "",
      preferred_date: "",
      preferred_time: ""
    }));
  }

  // ========================================
  // HANDLE DENTIST SELECTION
  // ========================================

  function selectDentist(id) {
    if (loading) return;

    setSlots([]);
    setError("");
    setAvailabilityError("");

    setForm(previous => ({
      ...previous,
      dentist_id: id,
      preferred_date: "",
      preferred_time: ""
    }));
  }

  // ========================================
  // HANDLE DATE SELECTION
  // ========================================

  function changeDate(event) {
    setSlots([]);
    setError("");
    setAvailabilityError("");

    setChecking(Boolean(event.target.value));

    setForm(previous => ({
      ...previous,
      preferred_date: event.target.value,
      preferred_time: ""
    }));
  }

  function selectTime(time) {
    if (loading || checking) return;

    if (!slots.some(
      slot =>
        slot.time === time &&
        slot.available
    )) {
      return;
    }

    setForm(previous => ({
      ...previous,
      preferred_time: time
    }));

    setError("");
  }

  function refreshAvailability() {
    setSlots([]);
    setChecking(true);

    setForm(previous => ({
      ...previous,
      preferred_time: ""
    }));

    setRefresh(previous => previous + 1);
  }

  // ========================================
  // APPOINTMENT VALIDATION
  // ========================================

  const canSubmit =
    services.includes(form.service) &&
    Boolean(selectedDentist) &&
    Boolean(form.preferred_date) &&
    slots.some(
      slot =>
        slot.time === form.preferred_time &&
        slot.available
    ) &&
    !checking &&
    !loading &&
    !loadingDentists &&
    !availabilityError &&
    !dentistError;

  // ========================================
  // SUBMIT APPOINTMENT
  // ========================================

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting.current) return;

    if (!canSubmit) {
      setError(
        "Complete all appointment selections first."
      );
      return;
    }

    submitting.current = true;

    setLoading(true);
    setError("");

    try {

      const response = await fetch(
        "/api/appointments",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json"
          },

          body: JSON.stringify(form)
        }
      );

      const data = await readResponse(response);

      setResult({
        ...data,
        booking: { ...form },
        dentist_name: selectedDentist.full_name
      });

    } catch (err) {
      setError(err.message);

      if (err.status === 409) {
        refreshAvailability();
      }

    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  function resetForm() {
    setForm(initialForm());
    setSlots([]);
    setError("");
    setAvailabilityError("");
    setResult(null);
  }

  // ========================================
  // SUCCESS SCREEN
  // ========================================

  if (result) {
    return (
      <section className="booking-panel">

        <div className="booking-success" role="status">

          <span className="booking-eyebrow">
            REQUEST RECEIVED
          </span>

          <h2>Thank you for your request.</h2>

          <p>
            Your appointment request has been saved.
          </p>

          <div className="appointment-summary">

            <p>
              <strong>Patient:</strong>{" "}
              {result.booking.full_name}
            </p>

            <p>
              <strong>Dentist:</strong>{" "}
              {result.dentist_name}
            </p>

            <p>
              <strong>Service:</strong>{" "}
              {result.booking.service}
            </p>

            <p>
              <strong>Date:</strong>{" "}
              {result.booking.preferred_date}
            </p>

            <p>
              <strong>Time:</strong>{" "}
              {formatTime(
                result.booking.preferred_time
              )}
            </p>

            <p>
              <strong>Status:</strong>{" "}
              Pending approval
            </p>

          </div>

          <small>Appointment reference</small>

          <p className="booking-reference">
            {result.appointment_id}
          </p>

          <p>
            Your appointment is not confirmed
            until the clinic approves it.
          </p>

          <button
            type="button"
            onClick={resetForm}
          >
            Submit another request
          </button>

        </div>

      </section>
    );
  }

  // ========================================
  // MAIN BOOKING FORM
  // ========================================

  return (
    <section className="booking-panel">

      <span className="booking-eyebrow">
        APPOINTMENT REQUEST
      </span>

      <h2>Find your next appointment.</h2>

      <p>
        Choose a dental service, select your
        dentist and find an available time.
      </p>

      <div className="booking-notice">

        <strong>Demonstration mode</strong>

        <p>
          This fictional clinic accepts demo
          requests only. Do not enter real
          patient information.
        </p>

      </div>

      <form
        className="booking-form"
        onSubmit={handleSubmit}
        aria-busy={loading}
      >

        <label>
          Full name

          <input
            value={form.full_name}
            readOnly
          />
        </label>

        <label>
          Email address

          <input
            type="email"
            value={form.email}
            readOnly
          />
        </label>

        {/* SERVICE SELECTION */}

        <label>
          01 — Choose your dental service

          <select
            value={form.service}
            onChange={changeService}
            disabled={loading}
            required
          >

            <option value="">
              Select a service
            </option>

            {services.map(service => (
              <option key={service} value={service}>
                {service}
              </option>
            ))}

          </select>
        </label>

        {/* DENTIST SELECTION */}

        {form.service && (

          <section className="dentist-selection">

            <h3>02 — Choose your dentist</h3>

            {loadingDentists && (
              <p role="status">
                Finding available dentists...
              </p>
            )}

            {dentistError && (
              <div
                className="booking-error"
                role="alert"
              >
                {dentistError}
              </div>
            )}

            {!loadingDentists &&
             !dentistError &&
             dentists.length === 0 && (
              <p>
                No active dentists provide
                this service.
              </p>
            )}

            <div className="dentist-options">

              {dentists.map(dentist => (

                <button
                  key={dentist.id}
                  type="button"
                  className={
                    "dentist-option" +
                    (
                      form.dentist_id === dentist.id
                        ? " selected"
                        : ""
                    )
                  }
                  disabled={loading}
                  aria-pressed={
                    form.dentist_id === dentist.id
                  }
                  onClick={() =>
                    selectDentist(dentist.id)
                  }
                >

                  <span className="dentist-avatar">

                    {dentist.full_name
                      .replace(/^Dr\.\s*/i, "")
                      .split(/\s+/)
                      .slice(0, 2)
                      .map(word => word[0])
                      .join("")}

                  </span>

                  <span className="dentist-details">

                    <strong>
                      {dentist.full_name}
                    </strong>

                    <small>
                      {dentist.specialty}
                    </small>

                    <small>
                      {dentist.description}
                    </small>

                  </span>

                  <span
                    className="dentist-radio"
                    aria-hidden="true"
                  />

                </button>

              ))}

            </div>

          </section>

        )}

        {/* DATE SELECTION */}

        {form.dentist_id && (

          <label>

            03 — Choose your appointment date

            <input
              type="date"
              min={getToday()}
              max={getMaximumDate()}
              value={form.preferred_date}
              disabled={loading}
              onChange={changeDate}
              required
            />

            <small>
              Up to 60 days in advance.
            </small>

          </label>

        )}

        {/* AVAILABLE TIME SLOTS */}

        {form.preferred_date && (

          <section className="availability-panel">

            <h3>04 — Choose your appointment time</h3>

            {checking && (
              <p role="status">
                Checking dentist availability...
              </p>
            )}

            {availabilityError && (
              <div
                className="booking-error"
                role="alert"
              >
                {availabilityError}
              </div>
            )}

            {!checking &&
             !availabilityError &&
             slots.length === 0 && (

              <p>
                This dentist has no working
                hours for the selected date.
                Please choose another day.
              </p>

            )}

            {!checking &&
             !availabilityError &&
             slots.length > 0 && (

              <>

                <p className="available-count">

                  {slots.filter(s => s.available).length}

                  {" "}available time slots

                </p>

                <div className="slot-grid">

                  {slots.map(slot => (

                    <button
                      key={slot.time}
                      type="button"

                      className={
                        "time-slot" +
                        (
                          !slot.available
                            ? " occupied"
                            : ""
                        ) +
                        (
                          form.preferred_time === slot.time
                            ? " selected"
                            : ""
                        )
                      }

                      disabled={
                        !slot.available || loading
                      }

                      aria-pressed={
                        form.preferred_time === slot.time
                      }

                      onClick={() =>
                        selectTime(slot.time)
                      }
                    >

                      <strong>
                        {formatTime(slot.time)}
                      </strong>

                      <small>
                        {!slot.available
                          ? "Unavailable"
                          : form.preferred_time === slot.time
                            ? "Selected"
                            : "Available"}
                      </small>

                    </button>

                  ))}

                </div>

              </>

            )}

            {!checking && (

              <button
                className="refresh-slots"
                type="button"
                disabled={loading}
                onClick={refreshAvailability}
              >
                Refresh availability
              </button>

            )}

          </section>

        )}

        {/* APPOINTMENT SUMMARY */}

        {selectedDentist &&
         form.preferred_date &&
         form.preferred_time && (

          <div className="appointment-summary">

            <h3>Appointment summary</h3>

            <p>{form.service}</p>

            <strong>
              {selectedDentist.full_name}
            </strong>

            <p>
              {form.preferred_date} ·{" "}
              {formatTime(form.preferred_time)}
            </p>

          </div>

        )}

        {error && (
          <div
            className="booking-error"
            role="alert"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
        >
          {loading
            ? "Submitting..."
            : "Request Appointment →"}
        </button>

        <small>
          Requests are subject to administrator
          approval. Availability may change.
        </small>

      </form>

    </section>
  );
}
