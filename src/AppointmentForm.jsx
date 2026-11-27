
import React, { useState, useRef } from "react";

// ========================================
// AVAILABLE DENTAL SERVICES
// ========================================

const services = [
  "Preventive care",
  "Cosmetic dentistry",
  "Orthodontics",
  "Restorative care",
  "Children’s dentistry",
  "Dental consultation"
];

// ========================================
// APPOINTMENT TIME OPTIONS
// ========================================

const times = [
  "09:00",
  "10:00",
  "11:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00"
];

// ========================================
// PHILIPPINE DATE
// ========================================

function getToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const get = type =>
    parts.find(part => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

// ========================================
// AUTOMATIC SERVICE SELECTION
// ========================================

function getInitialForm() {
  const selectedService = new URLSearchParams(
    window.location.search
  ).get("service");

  return {
    full_name: "Demo Patient",
    email: "demo@example.com",
    phone: "",
    service: services.includes(selectedService)
      ? selectedService
      : "",
    preferred_date: "",
    preferred_time: ""
  };
}

// ========================================
// APPOINTMENT FORM COMPONENT
// ========================================

export default function AppointmentForm() {

  const [form, setForm] = useState(getInitialForm);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [result, setResult] = useState(null);

  const submitting = useRef(false);

  const today = getToday();

  // ========================================
  // HANDLE INPUT CHANGES
  // ========================================

  function handleChange(event) {

    const { name, value } = event.target;

    setForm(previous => ({
      ...previous,
      [name]: value
    }));

    setError("");
  }

  // ========================================
  // FORMAT TIME FOR DISPLAY
  // ========================================

  function formatTime(time) {

    const [hour, minute] = time.split(":").map(Number);

    const period = hour >= 12 ? "PM" : "AM";

    const displayHour = hour % 12 || 12;

    return `${displayHour}:${String(minute).padStart(2, "0")} ${period}`;
  }

  // ========================================
  // RESET APPOINTMENT FORM
  // ========================================

  function resetForm() {

    setForm(getInitialForm());

    setError("");

    setResult(null);
  }

  // ========================================
  // SUBMIT APPOINTMENT TO CLOUDFLARE D1
  // ========================================

  async function handleSubmit(event) {

    event.preventDefault();

    if (submitting.current) return;

    setError("");
    setResult(null);

    // Validate selected service

    if (!services.includes(form.service)) {

      setError("Please select a dental service.");

      return;
    }

    // Validate preferred date

    if (
      !form.preferred_date ||
      form.preferred_date < getToday()
    ) {

      setError("Please select a valid appointment date.");

      return;
    }

    // Validate preferred time

    if (!times.includes(form.preferred_time)) {

      setError("Please select an appointment time.");

      return;
    }

    submitting.current = true;

    setLoading(true);

    try {

      const response = await fetch("/api/appointments", {

        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify(form)
      });

      const contentType =
        response.headers.get("content-type") || "";

      if (!contentType.includes("application/json")) {

        throw new Error(
          "The appointment API is unavailable. " +
          "Please test using the deployed Cloudflare website."
        );
      }

      const data = await response.json();

      if (!response.ok || !data.success) {

        throw new Error(
          data.error || "Unable to submit appointment."
        );
      }

      setResult(data);

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );

    } finally {

      submitting.current = false;

      setLoading(false);
    }
  }

  // ========================================
  // APPOINTMENT INTERFACE
  // ========================================

  return (

    <section className="booking-panel">

      <span className="booking-eyebrow">
        APPOINTMENT REQUEST
      </span>

      <h2>Book your visit.</h2>

      <p>
        Choose your preferred service, date and time.
        All requests are subject to clinic approval.
      </p>

      {/* Demo notice */}

      <div className="booking-notice">

        <strong>Demonstration mode</strong>

        <p>
          This is a fictional dental clinic website.
          Use demonstration information only.
          Do not submit real patient or medical information.
        </p>

      </div>

      {result ? (

        // ========================================
        // SUCCESS MESSAGE
        // ========================================

        <div
          className="booking-success"
          role="status"
        >

          <h3>
            Request submitted successfully!
          </h3>

          <p>
            Your demonstration appointment request
            has been saved to the database.
          </p>

          <hr />

          <p>
            <strong>Patient:</strong> {form.full_name}
          </p>

          <p>
            <strong>Service:</strong> {form.service}
          </p>

          <p>
            <strong>Preferred date:</strong>{" "}
            {form.preferred_date}
          </p>

          <p>
            <strong>Preferred time:</strong>{" "}
            {formatTime(form.preferred_time)}
          </p>

          <p>
            <strong>Status:</strong> Pending approval
          </p>

          <small>Appointment reference:</small>

          <p className="booking-reference">

            {result.appointment_id}

          </p>

          <p>
            This is an appointment request,
            not a confirmed booking.
          </p>

          <button
            type="button"
            onClick={resetForm}
          >

            Submit another request

          </button>

        </div>

      ) : (

        // ========================================
        // APPOINTMENT FORM
        // ========================================

        <form
          className="booking-form"
          onSubmit={handleSubmit}
          aria-busy={loading}
        >

          {/* Patient name */}

          <label>

            Full name

            <input
              type="text"
              name="full_name"
              value={form.full_name}
              readOnly
              required
            />

          </label>

          {/* Email address */}

          <label>

            Email address

            <input
              type="email"
              name="email"
              value={form.email}
              readOnly
              required
            />

          </label>

          {/* Dental service */}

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

          <div className="booking-grid">

            {/* Preferred date */}

            <label>

              Preferred date

              <input
                type="date"
                name="preferred_date"
                min={today}
                value={form.preferred_date}
                onChange={handleChange}
                disabled={loading}
                required
              />

            </label>

            {/* Preferred time */}

            <label>

              Preferred time

              <select
                name="preferred_time"
                value={form.preferred_time}
                onChange={handleChange}
                disabled={loading}
                required
              >

                <option value="">
                  Select time
                </option>

                {times.map(time => (

                  <option
                    key={time}
                    value={time}
                  >

                    {formatTime(time)}

                  </option>

                ))}

              </select>

            </label>

          </div>

          {/* Error message */}

          {error && (

            <div
              className="booking-error"
              role="alert"
            >

              {error}

            </div>

          )}

          {/* Submit button */}

          <button
            type="submit"
            disabled={loading}
          >

            {loading
              ? "Submitting appointment..."
              : "Request Appointment →"}

          </button>

          <small>

            Appointment requests require clinic approval.
            Selected times do not guarantee availability.

          </small>

        </form>

      )}

    </section>

  );
}
