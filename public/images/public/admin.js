
"use strict";

const $ = id => document.getElementById(id);

let adminToken = "";
let appointments = [];
let selectedAppointment = null;
let updating = false;
let sessionVersion = 0;

const allowedStatuses = [
  "pending",
  "approved",
  "declined",
  "rescheduled",
  "completed",
  "cancelled"
];

const transitions = {
  pending: [
    "approved",
    "declined",
    "rescheduled",
    "cancelled"
  ],
  approved: [
    "completed",
    "rescheduled",
    "cancelled"
  ],
  rescheduled: [
    "approved",
    "declined",
    "rescheduled",
    "cancelled"
  ],
  completed: [],
  declined: [],
  cancelled: []
};

const actionLabels = {
  approved: "Approve",
  declined: "Decline",
  rescheduled: "Reschedule",
  completed: "Complete",
  cancelled: "Cancel"
};

// ========================================
// SECURE DOM HELPERS
// ========================================

function element(tag, text = "", className = "") {

  const node = document.createElement(tag);

  node.textContent = text;

  if (className) {
    node.className = className;
  }

  return node;
}

function notify(message, success = false) {

  const node = $("dashboard-message");

  node.textContent = message;

  node.className = success
    ? "message success"
    : "message";
}

// ========================================
// ADMIN API REQUESTS
// ========================================

async function api(path, options = {}) {

  const version = sessionVersion;

  const response = await fetch(
    "/api/admin" + path,
    {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + adminToken
      }
    }
  );

  if (version !== sessionVersion) {
    throw new Error("Session ended.");
  }

  if (response.status === 401) {

    logout();

    throw new Error(
      "Invalid administrator credential."
    );
  }

  const type =
    response.headers.get("content-type") || "";

  if (!type.includes("application/json")) {

    throw new Error(
      "Admin API unavailable. Check Cloudflare deployment."
    );
  }

  const data = await response.json();

  if (!response.ok || !data.success) {

    throw new Error(
      data.error || "Request failed."
    );
  }

  return data;
}

// ========================================
// LOGIN
// ========================================

$("login-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const button = $("login-button");

    if (button.disabled) return;

    adminToken = $("access-key").value.trim();

    if (!/^[a-f0-9]{64}$/.test(adminToken)) {

      adminToken = "";

      $("login-message").textContent =
        "Enter a valid administrator access key.";

      return;
    }

    sessionVersion++;

    const version = sessionVersion;

    button.disabled = true;

    button.textContent = "Signing in...";

    $("login-message").textContent = "";

    try {

      await api("/session");

      if (version !== sessionVersion) return;

      $("access-key").value = "";

      $("login-screen").hidden = true;

      $("dashboard").hidden = false;

      await loadDashboard();

    } catch (error) {

      adminToken = "";

      $("access-key").value = "";

      $("login-message").textContent =
        error.message;

    } finally {

      button.disabled = false;

      button.textContent = "Sign in";
    }
  }
);

// ========================================
// LOGOUT
// ========================================

function logout() {

  sessionVersion++;

  adminToken = "";

  appointments = [];

  selectedAppointment = null;

  $("access-key").value = "";

  $("appointment-rows").replaceChildren();

  $("schedule-list").replaceChildren();

  $("search").value = "";

  $("status-filter").value = "";

  $("record-count").textContent = "0 records";

  [
    "total",
    "pending",
    "approved",
    "declined"
  ].forEach(key => {
    $("stat-" + key).textContent = "0";
  });

  if ($("reschedule-dialog").open) {
    $("reschedule-dialog").close();
  }

  $("dashboard").hidden = true;

  $("login-screen").hidden = false;
}

$("logout").addEventListener("click", logout);

// ========================================
// LOAD DATABASE RECORDS
// ========================================

async function loadDashboard() {

  const version = sessionVersion;

  const button = $("refresh");

  button.disabled = true;

  notify("Loading appointments...");

  try {

    const [records, statistics] =
      await Promise.all([
        api("/appointments"),
        api("/stats")
      ]);

    if (version !== sessionVersion) return;

    appointments = records.appointments;

    [
      "total",
      "pending",
      "approved",
      "declined"
    ].forEach(key => {

      $("stat-" + key).textContent =
        statistics.stats[key] || 0;
    });

    renderAppointments();

    renderSchedule();

    notify(
      "Appointment data is up to date.",
      true
    );

  } catch (error) {

    if (version === sessionVersion) {
      notify(error.message);
    }

  } finally {

    button.disabled = false;
  }
}

$("refresh").addEventListener(
  "click",
  loadDashboard
);

// ========================================
// DATE AND TIME FORMATTING
// ========================================

function formatDate(date) {

  const value = new Date(date + "T00:00:00Z");

  if (Number.isNaN(value.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat(
    "en-PH",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC"
    }
  ).format(value);
}

function formatTime(time) {

  const [hour, minute] =
    String(time).split(":").map(Number);

  if (!Number.isFinite(hour)) return time;

  return `${hour % 12 || 12}:${String(minute)
    .padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

function todayManila() {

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

// ========================================
// FILTER APPOINTMENTS
// ========================================

function filteredAppointments() {

  const search =
    $("search").value.toLowerCase().trim();

  const status = $("status-filter").value;

  return appointments.filter(appointment => {

    const matchesStatus =
      !status || appointment.status === status;

    const searchable = [
      appointment.full_name,
      appointment.email,
      appointment.service,
      appointment.id,
      appointment.preferred_date
    ].join(" ").toLowerCase();

    return matchesStatus &&
      searchable.includes(search);
  });
}

$("search").addEventListener(
  "input",
  renderAppointments
);

$("status-filter").addEventListener(
  "change",
  renderAppointments
);

// ========================================
// RENDER APPOINTMENT TABLE
// ========================================

function renderAppointments() {

  const tbody = $("appointment-rows");

  tbody.replaceChildren();

  const records = filteredAppointments();

  $("record-count").textContent =
    `${records.length} displayed records`;

  if (records.length === 0) {

    const row = element("tr");

    const cell = element(
      "td",
      "No appointment requests found.",
      "empty"
    );

    cell.colSpan = 5;

    row.append(cell);

    tbody.append(row);

    return;
  }

  records.forEach(appointment => {

    const row = element("tr");

    // Patient

    const patient = element("td");

    patient.append(
      element("strong", appointment.full_name),
      element("small", appointment.email)
    );

    // Service

    const service = element(
      "td",
      appointment.service
    );

    // Schedule

    const schedule = element("td");

    schedule.append(
      element(
        "strong",
        formatDate(appointment.preferred_date)
      ),
      element(
        "small",
        formatTime(appointment.preferred_time)
      )
    );

    // Status

    const status = element("td");

    const safeStatus = allowedStatuses.includes(
      appointment.status
    ) ? appointment.status : "unknown";

    status.append(
      element(
        "span",
        safeStatus,
        "status " + safeStatus
      )
    );

    // Actions

    const actions = element("td");

    const group = element(
      "div",
      "",
      "action-group"
    );

    const options =
      transitions[appointment.status] || [];

    options.forEach(nextStatus => {

      const button = element(
        "button",
        actionLabels[nextStatus],
        "action"
      );

      button.type = "button";

      button.disabled = updating;

      if (nextStatus === "approved") {
        button.classList.add("approve");
      }

      if (nextStatus === "declined") {
        button.classList.add("decline");
      }

      button.addEventListener("click", () => {

        if (nextStatus === "rescheduled") {

          openReschedule(appointment);

        } else {

          if (
            window.confirm(
              `Change this appointment to ${nextStatus}?`
            )
          ) {

            updateAppointment(
              appointment.id,
              { status: nextStatus }
            );
          }
        }
      });

      group.append(button);
    });

    if (!options.length) {

      group.append(
        element("small", "No available actions")
      );
    }

    actions.append(group);

    row.append(
      patient,
      service,
      schedule,
      status,
      actions
    );

    tbody.append(row);
  });
}

// ========================================
// UPDATE APPOINTMENT
// ========================================

async function updateAppointment(id, changes) {

  if (updating) return false;

  updating = true;

  const version = sessionVersion;

  renderAppointments();

  try {

    await api(
      "/appointments/" + encodeURIComponent(id),
      {
        method: "PATCH",
        body: JSON.stringify(changes)
      }
    );

    if (version !== sessionVersion) {
      return false;
    }

    await loadDashboard();

    return true;

  } catch (error) {

    if (version === sessionVersion) {
      notify(error.message);
    }

    return false;

  } finally {

    updating = false;

    if (adminToken) {
      renderAppointments();
    }
  }
}

// ========================================
// RESCHEDULE APPOINTMENT
// ========================================

function openReschedule(appointment) {

  if (updating) return;

  selectedAppointment = appointment.id;

  $("new-date").min = todayManila();

  $("new-date").value =
    appointment.preferred_date >= todayManila()
      ? appointment.preferred_date
      : todayManila();

  $("new-time").value =
    appointment.preferred_time;

  $("reschedule-dialog").showModal();
}

$("close-dialog").addEventListener(
  "click",
  () => $("reschedule-dialog").close()
);

$("reschedule-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    if (!selectedAppointment || updating) {
      return;
    }

    const id = selectedAppointment;

    const date = $("new-date").value;

    const time = $("new-time").value;

    if (!date || date < todayManila()) {
      return;
    }

    $("reschedule-dialog").close();

    selectedAppointment = null;

    await updateAppointment(
      id,
      {
        status: "rescheduled",
        preferred_date: date,
        preferred_time: time
      }
    );
  }
);

// ========================================
// SCHEDULE VIEW
// ========================================

function renderSchedule() {

  const container = $("schedule-list");

  container.replaceChildren();

  const records = appointments
    .filter(a =>
      ["approved", "pending", "rescheduled"]
        .includes(a.status)
    )
    .sort((a, b) =>
      (
        a.preferred_date +
        a.preferred_time
      ).localeCompare(
        b.preferred_date +
        b.preferred_time
      )
    );

  const days = new Map();

  records.forEach(appointment => {

    const date = appointment.preferred_date;

    if (!days.has(date)) {

      const section = element(
        "section",
        "",
        "schedule-day"
      );

      section.append(
        element("h3", formatDate(date))
      );

      days.set(date, section);

      container.append(section);
    }

    const item = element(
      "div",
      "",
      "schedule-item"
    );

    const details = element("div");

    details.append(
      element(
        "strong",
        formatTime(appointment.preferred_time)
      ),
      element(
        "p",
        appointment.full_name +
          " — " +
          appointment.service
      )
    );

    const status = element(
      "span",
      appointment.status,
      "status " + appointment.status
    );

    item.append(details, status);

    days.get(date).append(item);
  });

  if (!records.length) {

    container.append(
      element(
        "p",
        "No active appointment requests."
      )
    );
  }
}

// ========================================
// DASHBOARD NAVIGATION
// ========================================

function setView(view) {

  const titles = {
    overview: "Clinic overview",
    appointments: "Appointments",
    schedule: "Appointment schedule"
  };

  $("page-title").textContent =
    titles[view] || titles.overview;

  $("overview-panel").hidden =
    view !== "overview";

  $("appointments-panel").hidden =
    view === "schedule";

  $("schedule-panel").hidden =
    view !== "schedule";

  document
    .querySelectorAll("[data-view]")
    .forEach(button => {

      button.classList.toggle(
        "active",
        button.dataset.view === view
      );
    });
}

document
  .querySelectorAll("[data-view]")
  .forEach(button => {

    button.addEventListener("click", () => {

      setView(button.dataset.view);
    });
  });
