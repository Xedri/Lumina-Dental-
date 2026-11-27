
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

function getToday() {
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
    preferred_date: "",
    preferred_time: ""
  };
}

async function readResponse(response) {
  const type =
    response.headers.get("content-type") || "";

  if (!type.includes("application/json")) {
    throw new Error(
      "API unavailable. Please use the live Cloudflare website."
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

  const [slots, setSlots] = useState([]);

  const [checking, setChecking] = useState(false);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [availabilityError, setAvailabilityError] =
    useState("");

  const [result, setResult] = useState(null);

  const [refresh, setRefresh] = useState(0);

  const submitting = useRef(false);

  // ========================================
  // LOAD DATE AVAILABILITY
  // ========================================

  useEffect(() => {
    const controller = new AbortController();

    setSlots([]);
    setAvailabilityError("");

    if (!form.preferred_date) {
      setChecking(false);
      return;
    }

    setChecking(true);

    async function loadAvailability() {
      try {
        const response = await fetch(
          "/api/availability?date=" +
          encodeURIComponent(form.preferred_date),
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

    loadAvailability();

    return () => controller.abort();

  }, [form.preferred_date, refresh]);

  // ========================================
  // HANDLE FORM CHANGES
  // ========================================

  function handleChange(event) {
    const { name, value } = event.target;

    setError("");

    if (name === "preferred_date") {
      setSlots([]);
      setChecking(Boolean(value));
      setAvailabilityError("");
    }

    setForm(previous => ({
      ...previous,
      [name]: value,
      ...(name === "preferred_date"
        ? { preferred_time: "" }
        : {})
    }));
  }

  function selectTime(time) {
    if (loading || checking) return;

    const available = slots.some(
      slot =>
        slot.time === time &&
        slot.available
    );

    if (!available) return;

    setForm(previous => ({
      ...previous,
      preferred_time: time
    }));

    setError("");
  }

  // ========================================
  // SUBMIT APPOINTMENT
  // ========================================

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting.current) return;

    if (!services.includes(form.service)) {
      setError("Please select a dental service.");
      return;
    }

    if (checking || availabilityError) {
      setError("Please check availability first.");
      return;
    }

    if (
      !form.preferred_date ||
      form.preferred_date < getToday() ||
      form.preferred_date > getMaximumDate()
    ) {
      setError("Please select a valid appointment date.");
      return;
    }

    if (!slots.some(
      slot =>
        slot.time === form.preferred_time &&
        slot.available
    )) {
      setError("Please select an available time.");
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

      setResult(data);

    } catch (err) {
      setError(err.message);

      if (err.status === 409) {
        setForm(previous => ({
          ...previous,
          preferred_time: ""
        }));

        setSlots([]);
        setChecking(true);
        setRefresh(previous => previous + 1);
      }

    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  function resetForm() {
    setForm(initialForm());
    setSlots([]);
    setResult(null);
    setError("");
    setAvailabilityError("");
  }

  const selectedAvailable = slots.some(
    slot =>
      slot.time === form.preferred_time &&
      slot.available
  );

  const canSubmit =
    Boolean(form.service) &&
    Boolean(form.preferred_date) &&
    selectedAvailable &&
    !checking &&
    !loading &&
    !availabilityError;

  // ========================================
  // RENDER APPOINTMENT FORM
  // ========================================

  return (
    <section className="booking-panel">

      <span className="booking-eyebrow">
        APPOINTMENT REQUEST
      </span>

      <h2>Book your visit.</h2>

      <p>
        Select a dental service and choose
        an available appointment time.
      </p>

      <div className="booking-notice">
        <strong>Demonstration mode</strong>

        <p>
          This fictional clinic accepts demo
          requests only. Do not enter real
          patient information.
        </p>
      </div>

      {result ? (

        <div className="booking-success" role="status">

          <h3>Request submitted successfully!</h3>

          <p>
            Your appointment request has been saved.
          </p>

          <hr />

          <p>
            <strong>Patient:</strong>{" "}
            {form.full_name}
          </p>

          <p>
            <strong>Service:</strong>{" "}
            {form.service}
          </p>

          <p>
            <strong>Date:</strong>{" "}
            {form.preferred_date}
          </p>

          <p>
            <strong>Time:</strong>{" "}
            {formatTime(form.preferred_time)}
          </p>

          <p>
            <strong>Status:</strong> Pending approval
          </p>

          <small>Appointment reference</small>

          <p className="booking-reference">
            {result.appointment_id}
          </p>

          <p>
            Your time slot is not reserved
            until the clinic approves your request.
          </p>

          <button
            type="button"
            onClick={resetForm}
          >
            Submit another request
          </button>

        </div>

      ) : (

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

          <label>
            Dental service

            <select
              name="service"
              value={form.service}
              onChange={handleChange}
              disabled={loading}
              required
            >
              <option value="">
                Select a service
              </option>

              {services.map(service => (
                <option
                  key={service}
                  value={service}
                >
                  {service}
                </option>
              ))}
            </select>

          </label>

          <label>
            Preferred date

            <input
              type="date"
              name="preferred_date"
              min={getToday()}
              max={getMaximumDate()}
              value={form.preferred_date}
              onChange={handleChange}
              disabled={loading}
              required
            />

            <small>
              Monday–Saturday.
              Up to 60 days in advance.
            </small>
          </label>

          <section className="availability-panel">

            <h3>Available appointment times</h3>

            {!form.preferred_date && (
              <p>
                Select a date to check availability.
              </p>
            )}

            {checking && (
              <p role="status">
                Checking availability...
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
             slots.length > 0 && (

              <>

                <p className="available-count">
                  {slots.filter(s => s.available).length}
                  {" "}available time slots
                </p>

                <div className="slot-grid">

                  {slots.map(slot => (

                    <button
                      type="button"
                      key={slot.time}
                      className={
                        "time-slot" +
                        (!slot.available
                          ? " occupied"
                          : "") +
                        (form.preferred_time === slot.time
                          ? " selected"
                          : "")
                      }
                      disabled={!slot.available || loading}
                      aria-pressed={
                        form.preferred_time === slot.time
                      }
                      onClick={() => selectTime(slot.time)}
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

                <div className="slot-legend">

                  <span>
                    <i className="legend-available" />
                    Available
                  </span>

                  <span>
                    <i className="legend-selected" />
                    Selected
                  </span>

                  <span>
                    <i className="legend-occupied" />
                    Unavailable
                  </span>

                </div>

                <button
                  type="button"
                  className="refresh-slots"
                  disabled={loading}
                  onClick={() => {
                    setForm(previous => ({
                      ...previous,
                      preferred_time: ""
                    }));

                    setChecking(true);
                    setSlots([]);
                    setRefresh(previous => previous + 1);
                  }}
                >
                  Refresh availability
                </button>

              </>

            )}

          </section>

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
              ? "Submitting appointment..."
              : "Request Appointment →"}
          </button>

          <small>
            Appointment requests require approval.
            Availability may change before confirmation.
          </small>

        </form>

      )}

    </section>
  );
}
