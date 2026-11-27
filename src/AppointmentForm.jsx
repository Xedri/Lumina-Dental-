
import { useState } from "react";

const services = [
  "General Dentistry",
  "Cosmetic Dentistry",
  "Orthodontics",
  "Restorative Dentistry",
  "Pediatric Dentistry",
  "Dental Consultation"
];

const times = [
  "09:00", "10:00", "11:00",
  "13:00", "14:00", "15:00",
  "16:00", "17:00"
];

export default function AppointmentForm() {
  const [form, setForm] = useState({
    full_name: "Demo Patient",
    email: "demo@example.com",
    phone: "",
    service: "",
    preferred_date: "",
    preferred_time: ""
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());

  function handleChange(event) {
    const { name, value } = event.target;

    setForm(previous => ({
      ...previous,
      [name]: value
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(form)
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to submit appointment."
        );
      }

      setResult(data);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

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

      <div className="booking-notice">
        Portfolio demonstration. Use fictional
        patient information only.
      </div>

      {result ? (
        <div className="booking-success" role="status">
          <h3>Request submitted successfully!</h3>

          <p>
            Your demo appointment is pending approval.
          </p>

          <small>Appointment reference:</small>
          <p className="booking-reference">
            {result.appointment_id}
          </p>

          <button
            type="button"
            onClick={() => setResult(null)}
          >
            Submit another request
          </button>
        </div>
      ) : (
        <form
          className="booking-form"
          onSubmit={handleSubmit}
        >
          <label>
            Full name
            <input
              name="full_name"
              value={form.full_name}
              onChange={handleChange}
              required
            />
          </label>

          <label>
            Email address
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              required
            />
          </label>

          <label>
            Dental service
            <select
              name="service"
              value={form.service}
              onChange={handleChange}
              required
            >
              <option value="">Select a service</option>

              {services.map(service => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </select>
          </label>

          <div className="booking-grid">
            <label>
              Preferred date
              <input
                type="date"
                name="preferred_date"
                min={today}
                value={form.preferred_date}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              Preferred time
              <select
                name="preferred_time"
                value={form.preferred_time}
                onChange={handleChange}
                required
              >
                <option value="">Select time</option>

                {times.map(time => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="booking-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading}>
            {loading
              ? "Submitting..."
              : "Request Appointment →"}
          </button>

        </form>
      )}
    </section>
  );
}
