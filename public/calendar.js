
"use strict";

const $ = id => document.getElementById(id);

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday"
];

const STATUSES = [
  "pending",
  "approved",
  "declined",
  "rescheduled",
  "completed",
  "cancelled"
];

const TRANSITIONS = {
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
  cancelled: [],
  declined: []
};

const ACTIONS = {
  approved: "Approve",
  declined: "Decline",
  rescheduled: "Reschedule",
  completed: "Complete",
  cancelled: "Cancel"
};

let token = "";
let sessionVersion = 0;
let requestVersion = 0;
let slotVersion = 0;

let calendarController = null;
let slotController = null;

let view = "month";
let selectedDate = todayManila();

let loading = false;
let busy = false;

let selectedAppointment = null;

let data = emptyData();

// ========================================
// GENERAL HELPERS
// ========================================

function emptyData() {
  return {
    appointments: [],
    dentists: [],
    schedules: [],
    leaves: [],
    services: []
  };
}

function el(tag, text, className) {

  const node = document.createElement(tag);

  if (text !== undefined) {
    node.textContent = text;
  }

  if (className) {
    node.className = className;
  }

  return node;
}

function button(text, handler, className = "") {

  const node = el("button", text, className);

  node.type = "button";

  node.addEventListener("click", handler);

  return node;
}

function safeStatus(status) {
  return STATUSES.includes(status)
    ? status
    : "unknown";
}

function statusBadge(status) {

  const value = safeStatus(status);

  return el(
    "span",
    value.charAt(0).toUpperCase() + value.slice(1),
    "status " + value
  );
}

// ========================================
// DATE HELPERS
// ========================================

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
    parts.find(part => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function dateObject(date) {
  return new Date(date + "T00:00:00Z");
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, count) {

  const value = dateObject(date);

  value.setUTCDate(
    value.getUTCDate() + count
  );

  return dateKey(value);
}

function validDate(date) {

  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return false;
  }

  const value = dateObject(date);

  return (
    !Number.isNaN(value.getTime()) &&
    dateKey(value) === date
  );
}

function startOfWeek(date) {

  const day = dateObject(date).getUTCDay();

  return addDays(
    date,
    -((day + 6) % 7)
  );
}

function formatDate(date, options) {

  return dateObject(date).toLocaleDateString(
    "en-US",
    {
      ...options,
      timeZone: "UTC"
    }
  );
}

function formatTime(time) {

  if (!time) return "";

  const [hour, minute] =
    time.split(":").map(Number);

  return `${hour % 12 || 12}:${String(minute)
    .padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

function maximumDate() {
  return addDays(todayManila(), 60);
}

// ========================================
// CALENDAR PERIOD
// ========================================

function getRange() {

  if (view === "day") {
    return {
      start: selectedDate,
      end: selectedDate,
      length: 1
    };
  }

  if (view === "week") {

    const start = startOfWeek(selectedDate);

    return {
      start,
      end: addDays(start, 6),
      length: 7
    };
  }

  const first =
    selectedDate.slice(0, 7) + "-01";

  const start = startOfWeek(first);

  return {
    start,
    end: addDays(start, 41),
    length: 42
  };
}

function changePeriod(direction) {

  let nextDate;

  if (view === "day") {

    nextDate = addDays(
      selectedDate,
      direction
    );

  } else if (view === "week") {

    nextDate = addDays(
      selectedDate,
      direction * 7
    );

  } else {

    const date = dateObject(
      selectedDate.slice(0, 7) + "-01"
    );

    date.setUTCMonth(
      date.getUTCMonth() + direction
    );

    nextDate = dateKey(date);
  }

  if (
    nextDate < "1900-01-01" ||
    nextDate > "2100-12-31"
  ) return;

  selectedDate = nextDate;

  loadCalendar();
}

function renderTitle() {

  const range = getRange();

  if (view === "month") {

    $("calendar-title").textContent =
      formatDate(selectedDate, {
        month: "long",
        year: "numeric"
      });

  } else if (view === "week") {

    $("calendar-title").textContent =

      formatDate(range.start, {
        month: "short",
        day: "numeric"
      })

      + " – " +

      formatDate(range.end, {
        month: "short",
        day: "numeric",
        year: "numeric"
      });

  } else {

    $("calendar-title").textContent =
      formatDate(selectedDate, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
      });

  }

  $("jump-date").value = selectedDate;

  $("selected-date-title").textContent =
    formatDate(selectedDate, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });
}

// ========================================
// API CONNECTION
// ========================================

async function api(path, options = {}) {

  const version = sessionVersion;

  const response = await fetch(path, {

    ...options,

    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    },

    cache: "no-store"

  });

  if (version !== sessionVersion) {
    throw new Error("Session ended.");
  }

  if (response.status === 401) {

    logout();

    $("login-message").textContent =
      "Invalid access key or session ended.";

    throw new Error(
      "Unauthorized administrator access."
    );
  }

  const type =
    response.headers.get("content-type") || "";

  if (!type.includes("application/json")) {
    throw new Error(
      "Calendar API unavailable. Use the live Cloudflare website."
    );
  }

  const result = await response.json();

  if (version !== sessionVersion) {
    throw new Error("Session ended.");
  }

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "Request failed."
    );
  }

  return result;
}

// ========================================
// LOGIN
// ========================================

$("login-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const key = $("access-key").value.trim();

    if (!/^[a-f0-9]{64}$/.test(key)) {

      $("login-message").textContent =
        "Enter your valid 64-character access key.";

      return;
    }

    const version = ++sessionVersion;

    token = key;

    $("login-button").disabled = true;

    $("login-message").textContent =
      "Signing in...";

    try {

      await api("/api/admin/session");

      if (version !== sessionVersion) return;

      $("access-key").value = "";

      $("login-screen").hidden = true;
      $("dashboard").hidden = false;

      $("login-message").textContent = "";

      selectedDate = todayManila();

      await loadCalendar();

    } catch (error) {

      if (version === sessionVersion) {

        token = "";

        $("access-key").value = "";

        $("login-message").textContent =
          error.message;

      }

    } finally {

      $("login-button").disabled = false;

    }
  }
);

// ========================================
// LOGOUT
// ========================================

function logout() {

  sessionVersion++;
  requestVersion++;
  slotVersion++;

  calendarController?.abort();
  slotController?.abort();

  token = "";

  data = emptyData();

  selectedAppointment = null;

  busy = false;
  loading = false;

  if ($("appointment-dialog").open) {
    $("appointment-dialog").close();
  }

  [
    "calendar-grid",
    "day-appointments",
    "day-schedules",
    "appointment-details",
    "appointment-actions",
    "new-dentist",
    "new-time"
  ].forEach(id => {
    $(id).replaceChildren();
  });

  [
    "stat-total",
    "stat-approved",
    "stat-pending",
    "stat-rescheduled"
  ].forEach(id => {
    $(id).textContent = "0";
  });

  $("dentist-filter").replaceChildren(
    new Option("All dentists", "all")
  );

  $("status-filter").value = "all";

  $("reschedule-form").reset();
  $("reschedule-form").hidden = true;

  $("calendar-message").textContent = "";
  $("dialog-message").textContent = "";
  $("login-message").textContent = "";

  $("appointment-dialog")
    .querySelectorAll("button, select, input")
    .forEach(control => {
      control.disabled = false;
    });

  resetSlots();

  $("dashboard").hidden = true;
  $("login-screen").hidden = false;

  $("access-key").value = "";
  $("access-key").focus();

}

$("logout").addEventListener(
  "click",
  logout
);

// ========================================
// LOAD CALENDAR
// ========================================

async function loadCalendar() {

  if (!token) return;

  calendarController?.abort();

  calendarController = new AbortController();

  const controller = calendarController;

  const version = ++requestVersion;

  const session = sessionVersion;

  const range = getRange();

  loading = true;

  renderTitle();

  data = emptyData();

  $("calendar-grid").replaceChildren();
  $("day-appointments").replaceChildren();
  $("day-schedules").replaceChildren();

  renderStats();

  $("calendar-message").textContent =
    "Loading calendar...";

  try {

    const params = new URLSearchParams({
      start: range.start,
      end: range.end
    });

    const result = await api(
      "/api/admin/calendar?" + params.toString(),
      {
        signal: controller.signal
      }
    );

    if (
      version !== requestVersion ||
      session !== sessionVersion
    ) return;

    data = result;

    loading = false;

    populateDentists();

    renderAll();

    $("calendar-message").textContent =
      "Calendar data is up to date.";

  } catch (error) {

    if (
      error.name === "AbortError" ||
      version !== requestVersion ||
      session !== sessionVersion
    ) return;

    loading = false;

    $("calendar-message").textContent =
      error.message;

  }
}

function populateDentists() {

  const select = $("dentist-filter");

  const previous = select.value;

  select.replaceChildren(
    new Option("All dentists", "all")
  );

  for (const dentist of data.dentists) {

    const name = dentist.full_name +

      (
        Number(dentist.is_active) === 0
          ? " (Inactive)"
          : ""
      );

    select.append(
      new Option(name, dentist.id)
    );

  }

  if (
    data.appointments.some(a => !a.dentist_id)
  ) {

    select.append(
      new Option("Unassigned", "unassigned")
    );

  }

  if (
    [...select.options].some(
      option => option.value === previous
    )
  ) {

    select.value = previous;

  }
}

// ========================================
// FILTERS AND STATISTICS
// ========================================

function filteredAppointments() {

  const dentist = $("dentist-filter").value;

  const status = $("status-filter").value;

  return data.appointments.filter(a =>

    (
      dentist === "all" ||

      (
        dentist === "unassigned" &&
        !a.dentist_id
      ) ||

      a.dentist_id === dentist
    )

    &&

    (
      status === "all" ||
      a.status === status
    )

  );
}

function appointmentsFor(date) {

  return filteredAppointments().filter(
    a => a.preferred_date === date
  );
}

function renderStats() {

  const records = filteredAppointments().filter(a =>

    view !== "month" ||

    a.preferred_date.slice(0, 7) ===
      selectedDate.slice(0, 7)

  );

  $("stat-total").textContent =
    records.length;

  for (const status of [
    "approved",
    "pending",
    "rescheduled"
  ]) {

    $("stat-" + status).textContent =
      records.filter(
        a => a.status === status
      ).length;

  }
}

function renderAll() {

  if (loading) return;

  renderTitle();
  renderStats();
  renderCalendar();
  renderDailyAgenda();
  renderSchedules();

}

function selectDate(date) {

  if (loading) return;

  if (
    view === "month" &&
    date.slice(0, 7) !== selectedDate.slice(0, 7)
  ) {

    selectedDate = date;

    loadCalendar();

    return;
  }

  selectedDate = date;

  renderAll();
}

// ========================================
// MONTH AND WEEK VIEWS
// ========================================

function renderCalendar() {

  const container = $("calendar-grid");

  container.replaceChildren();

  container.className = view + "-grid";

  if (view === "day") {

    renderDayTimeline(container);

    return;
  }

  for (const day of DAYS) {

    container.append(
      el(
        "div",
        day.slice(0, 3),
        "weekday-heading"
      )
    );
  }

  const range = getRange();

  const filtered = filteredAppointments();

  const recordsByDate = new Map();

  for (const appointment of filtered) {

    const date = appointment.preferred_date;

    if (!recordsByDate.has(date)) {
      recordsByDate.set(date, []);
    }

    recordsByDate.get(date).push(appointment);
  }

  for (let i = 0; i < range.length; i++) {

    const date = addDays(range.start, i);

    const records =
      recordsByDate.get(date) || [];

    const cell = el(
      "article",
      undefined,
      "calendar-cell"
    );

    if (
      view === "month" &&
      date.slice(0, 7) !== selectedDate.slice(0, 7)
    ) {
      cell.classList.add("outside-month");
    }

    if (date === selectedDate) {
      cell.classList.add("selected-day");
    }

    if (date === todayManila()) {
      cell.classList.add("today");
    }

    const heading = button(

      String(dateObject(date).getUTCDate()),

      () => selectDate(date),

      "date-button"

    );

    heading.setAttribute(
      "aria-label",
      formatDate(date, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
      })
    );

    heading.setAttribute(
      "aria-pressed",
      String(date === selectedDate)
    );

    cell.append(heading);

    const maxVisible =
      view === "month" ? 3 : 20;

    for (
      const appointment
      of records.slice(0, maxVisible)
    ) {

      const event = button(

        formatTime(appointment.preferred_time) +

        " · " +

        appointment.service,

        () => openAppointment(appointment.id),

        "calendar-event " +
          safeStatus(appointment.status)

      );

      event.title =

        appointment.dentist_name +

        " — " +

        appointment.service +

        " — " +

        appointment.status;

      event.setAttribute(
        "aria-label",
        event.textContent + " " + event.title
      );

      cell.append(event);
    }

    if (records.length > maxVisible) {

      cell.append(
        button(

          "+" +
            (records.length - maxVisible) +
            " more",

          () => selectDate(date),

          "more-events"

        )
      );
    }

    const dentistId =
      $("dentist-filter").value;

    const leaves = data.leaves.filter(l =>

      l.unavailable_date === date &&

      (
        dentistId === "all" ||
        l.dentist_id === dentistId
      )

    );

    if (leaves.length) {

      cell.append(
        el(
          "span",
          leaves.length + " on leave",
          "leave-indicator"
        )
      );
    }

    container.append(cell);
  }
}

// ========================================
// DAILY TIMELINE
// ========================================

function renderDayTimeline(container) {

  const records = appointmentsFor(selectedDate);

  for (let hour = 0; hour < 24; hour++) {

    const time =
      String(hour).padStart(2, "0") + ":00";

    const row = el(
      "div",
      undefined,
      "timeline-row"
    );

    row.append(
      el("strong", formatTime(time))
    );

    const events = el(
      "div",
      undefined,
      "timeline-events"
    );

    const matches = records.filter(
      a => a.preferred_time.slice(0, 2) ===
        time.slice(0, 2)
    );

    for (const appointment of matches) {

      events.append(
        button(

          formatTime(appointment.preferred_time) +

          " · " +

          appointment.service +

          " — " +

          appointment.dentist_name,

          () => openAppointment(appointment.id),

          "calendar-event " +
            safeStatus(appointment.status)

        )
      );
    }

    if (!matches.length) {

      events.append(
        el("span", "—", "muted")
      );

    }

    row.append(events);

    container.append(row);
  }
}

// ========================================
// DAILY AGENDA
// ========================================

function renderDailyAgenda() {

  const container = $("day-appointments");

  container.replaceChildren();

  const records = appointmentsFor(selectedDate);

  if (!records.length) {

    container.append(
      el(
        "p",
        "No appointments match the selected date and filters.",
        "empty-state"
      )
    );

    return;
  }

  for (const appointment of records) {

    const row = el(
      "article",
      undefined,
      "agenda-row"
    );

    const time = el(
      "strong",
      formatTime(appointment.preferred_time),
      "agenda-time"
    );

    const info = el(
      "div",
      undefined,
      "agenda-info"
    );

    info.append(

      el("h3", appointment.service),

      el(
        "p",
        appointment.full_name,
        "muted"
      ),

      el(
        "p",
        appointment.dentist_name,
        "muted"
      )

    );

    const actions = el(
      "div",
      undefined,
      "agenda-actions"
    );

    actions.append(

      statusBadge(appointment.status),

      button(
        "Details",
        () => openAppointment(appointment.id)
      )

    );

    row.append(time, info, actions);

    container.append(row);

  }
}

// ========================================
// PRACTITIONER AVAILABILITY
// ========================================

function renderSchedules() {

  const container = $("day-schedules");

  container.replaceChildren();

  const filter = $("dentist-filter").value;

  const weekday =
    dateObject(selectedDate).getUTCDay();

  const dentists = data.dentists.filter(d =>

    d.id !== "dentist-legacy" &&

    (
      filter === "all" ||
      d.id === filter
    )

  );

  if (!dentists.length) {

    container.append(
      el(
        "p",
        "No practitioner schedules available.",
        "muted"
      )
    );

    return;
  }

  for (const dentist of dentists) {

    const row = el(
      "article",
      undefined,
      "schedule-card"
    );

    const title = el(
      "div",
      undefined,
      "schedule-info"
    );

    title.append(

      el("h3", dentist.full_name),

      el("p", dentist.specialty, "muted")

    );

    const details = el("div");

    const leave = data.leaves.find(l =>

      l.dentist_id === dentist.id &&

      l.unavailable_date === selectedDate

    );

    const schedule = data.schedules.find(s =>

      s.dentist_id === dentist.id &&

      Number(s.day_of_week) === weekday &&

      Number(s.is_available) === 1

    );

    if (Number(dentist.is_active) === 0) {

      details.append(
        el("span", "Inactive", "status cancelled")
      );

    } else if (leave) {

      details.append(

        el(
          "span",
          "On leave",
          "status declined"
        ),

        el(
          "p",
          leave.reason || "Unavailable",
          "muted"
        )

      );

    } else if (!schedule) {

      details.append(
        el(
          "span",
          "Non-working day",
          "status cancelled"
        )
      );

    } else {

      details.append(

        el(
          "span",
          "Working day",
          "status approved"
        ),

        el(

          "p",

          formatTime(schedule.start_time) +

          " – " +

          formatTime(schedule.end_time)

        )

      );

      if (
        schedule.break_start &&
        schedule.break_end
      ) {

        details.append(
          el(

            "p",

            "Break: " +

            formatTime(schedule.break_start) +

            " – " +

            formatTime(schedule.break_end),

            "muted"

          )
        );
      }

      const approved = data.appointments.filter(a =>

        a.dentist_id === dentist.id &&

        a.preferred_date === selectedDate &&

        a.status === "approved"

      ).length;

      details.append(
        el(
          "p",
          approved + " approved appointment(s)",
          "muted"
        )
      );
    }

    row.append(title, details);

    container.append(row);

  }
}

// ========================================
// APPOINTMENT DETAILS
// ========================================

function openAppointment(id) {

  if (busy || loading) return;

  const appointment = data.appointments.find(
    a => a.id === id
  );

  if (!appointment) return;

  selectedAppointment = { ...appointment };

  resetSlots();

  $("reschedule-form").hidden = true;

  $("dialog-message").textContent = "";

  const details = $("appointment-details");

  details.replaceChildren();

  const fields = [

    ["Patient", appointment.full_name],

    ["Service", appointment.service],

    ["Dentist", appointment.dentist_name],

    [

      "Date",

      formatDate(
        appointment.preferred_date,
        {
          month: "long",
          day: "numeric",
          year: "numeric"
        }
      )

    ],

    [

      "Time",

      formatTime(appointment.preferred_time)

    ],

    ["Reference", appointment.id]

  ];

  for (const [label, value] of fields) {

    const row = el(
      "div",
      undefined,
      "detail-row"
    );

    row.append(

      el("span", label, "muted"),

      el("strong", value)

    );

    details.append(row);
  }

  details.append(
    statusBadge(appointment.status)
  );

  const actions = $("appointment-actions");

  actions.replaceChildren();

  for (
    const status
    of TRANSITIONS[appointment.status] || []
  ) {

    actions.append(

      button(

        ACTIONS[status],

        () => {

          if (status === "rescheduled") {
            openReschedule();
          } else {
            changeStatus(status);
          }

        },

        status === "approved"
          ? "primary"
          : ""

      )

    );
  }

  if (!$("appointment-dialog").open) {

    $("appointment-dialog").showModal();

  }
}

// ========================================
// UPDATE APPOINTMENT
// ========================================

async function updateAppointment(payload) {

  if (busy || !selectedAppointment) {
    return;
  }

  const appointmentId =
    selectedAppointment.id;

  const session = sessionVersion;

  busy = true;

  slotVersion++;

  slotController?.abort();

  const controls = [
    ...$("appointment-dialog")
      .querySelectorAll("button, input, select")
  ];

  const states = controls.map(
    control => control.disabled
  );

  controls.forEach(
    control => control.disabled = true
  );

  $("dialog-message").textContent =
    "Saving appointment...";

  try {

    await api(

      "/api/admin/appointments/" +

      encodeURIComponent(appointmentId),

      {

        method: "PATCH",

        body: JSON.stringify(payload)

      }

    );

    if (session !== sessionVersion) return;

    if (
      payload.status === "rescheduled" &&
      validDate(payload.preferred_date)
    ) {

      selectedDate = payload.preferred_date;

    }

    $("appointment-dialog").close();

    selectedAppointment = null;

    await loadCalendar();

  } catch (error) {

    if (session !== sessionVersion) return;

    $("dialog-message").textContent =
      error.message;

  } finally {

    if (session === sessionVersion) {

      busy = false;

      controls.forEach((control, i) => {
        control.disabled = states[i];
      });

      if (!$("appointment-dialog").open) {
        resetSlots();
      }
    }
  }
}

function changeStatus(status) {

  if (!selectedAppointment || busy) return;

  if (
    !confirm(
      "Confirm action: " + ACTIONS[status] + "?"
    )
  ) return;

  updateAppointment({ status });
}

// ========================================
// RESCHEDULE FORM
// ========================================

function resetSlots() {

  slotVersion++;

  slotController?.abort();

  $("new-time").replaceChildren(

    new Option(
      "Check availability first",
      ""
    )

  );

  $("new-time").disabled = true;

  $("save-reschedule").disabled = true;

  $("check-availability").disabled = false;
}

function openReschedule() {

  if (!selectedAppointment || busy) return;

  $("reschedule-form").hidden = false;

  $("dialog-message").textContent = "";

  $("new-dentist").replaceChildren(

    new Option("Select a dentist", "")

  );

  const eligible = data.dentists.filter(d =>

    Number(d.is_active) === 1 &&

    d.id !== "dentist-legacy" &&

    data.services.some(s =>

      s.dentist_id === d.id &&

      s.service === selectedAppointment.service

    )

  );

  for (const dentist of eligible) {

    $("new-dentist").append(
      new Option(
        dentist.full_name,
        dentist.id
      )
    );

  }

  if (
    eligible.some(
      d => d.id === selectedAppointment.dentist_id
    )
  ) {

    $("new-dentist").value =
      selectedAppointment.dentist_id;

  }

  $("new-date").min = todayManila();

  $("new-date").max = maximumDate();

  $("new-date").value =

    selectedAppointment.preferred_date >=
      todayManila() &&

    selectedAppointment.preferred_date <=
      maximumDate()

      ? selectedAppointment.preferred_date

      : todayManila();

  resetSlots();

  if (!eligible.length) {

    $("dialog-message").textContent =
      "No active dentists provide this service.";

  }

}

$("new-dentist").addEventListener(
  "change",
  resetSlots
);

$("new-date").addEventListener(
  "change",
  resetSlots
);

$("new-time").addEventListener(
  "change",
  () => {

    $("save-reschedule").disabled =
      !$("new-time").value;

  }
);

// ========================================
// CHECK AVAILABLE TIME SLOTS
// ========================================

$("check-availability").addEventListener(

  "click",

  async () => {

    if (!selectedAppointment || busy) return;

    resetSlots();

    const dentist = $("new-dentist").value;

    const date = $("new-date").value;

    if (

      !dentist ||

      !validDate(date) ||

      date < todayManila() ||

      date > maximumDate()

    ) {

      $("dialog-message").textContent =
        "Select a valid dentist and appointment date.";

      return;
    }

    slotController = new AbortController();

    const controller = slotController;

    const version = ++slotVersion;

    const session = sessionVersion;

    const appointmentId =
      selectedAppointment.id;

    $("check-availability").disabled = true;

    $("dialog-message").textContent =
      "Checking availability...";

    try {

      const params = new URLSearchParams({

        dentist_id: dentist,

        date,

        service: selectedAppointment.service

      });

      const result = await api(

        "/api/availability?" +

        params.toString(),

        {
          signal: controller.signal
        }

      );

      if (

        version !== slotVersion ||

        session !== sessionVersion ||

        selectedAppointment?.id !== appointmentId

      ) return;

      const slots = result.slots.filter(
        slot => slot.available
      );

      $("new-time").replaceChildren(

        new Option(
          "Select an available time",
          ""
        )

      );

      for (const slot of slots) {

        $("new-time").append(
          new Option(
            formatTime(slot.time),
            slot.time
          )
        );

      }

      $("new-time").disabled =
        slots.length === 0;

      $("dialog-message").textContent =

        slots.length

          ? slots.length + " available time slot(s)."

          : "No available times. Choose another date or dentist.";

    } catch (error) {

      if (

        error.name === "AbortError" ||

        version !== slotVersion ||

        session !== sessionVersion

      ) return;

      $("dialog-message").textContent =
        error.message;

    } finally {

      if (

        version === slotVersion &&

        session === sessionVersion

      ) {

        $("check-availability").disabled = false;

      }
    }

  }

);

// ========================================
// SAVE RESCHEDULE
// ========================================

$("reschedule-form").addEventListener(

  "submit",

  event => {

    event.preventDefault();

    const time = $("new-time").value;

    if (

      !time ||

      $("new-time").disabled ||

      $("save-reschedule").disabled

    ) return;

    updateAppointment({

      status: "rescheduled",

      dentist_id: $("new-dentist").value,

      preferred_date: $("new-date").value,

      preferred_time: time

    });

  }

);

// ========================================
// CALENDAR CONTROLS
// ========================================

$("previous").addEventListener(
  "click",
  () => changePeriod(-1)
);

$("next").addEventListener(
  "click",
  () => changePeriod(1)
);

$("today").addEventListener(
  "click",
  () => {

    selectedDate = todayManila();

    loadCalendar();

  }
);

$("refresh").addEventListener(
  "click",
  loadCalendar
);

$("jump-date").addEventListener(
  "change",
  event => {

    const date = event.target.value;

    if (

      !validDate(date) ||

      date < "1900-01-01" ||

      date > "2100-12-31"

    ) return;

    selectedDate = date;

    loadCalendar();

  }
);

$("dentist-filter").addEventListener(
  "change",
  renderAll
);

$("status-filter").addEventListener(
  "change",
  renderAll
);

document.querySelectorAll("[data-view]")
  .forEach(node => {

    node.addEventListener("click", () => {

      view = node.dataset.view;

      document.querySelectorAll("[data-view]")
        .forEach(item => {

          const active =
            item.dataset.view === view;

          item.classList.toggle(
            "active",
            active
          );

          item.setAttribute(
            "aria-pressed",
            String(active)
          );

        });

      loadCalendar();

    });

  });

// ========================================
// DIALOG CONTROLS
// ========================================

$("close-dialog").addEventListener(

  "click",

  () => {

    if (!busy) {
      $("appointment-dialog").close();
    }

  }

);

$("appointment-dialog").addEventListener(

  "cancel",

  event => {

    if (busy) event.preventDefault();

  }

);

$("appointment-dialog").addEventListener(

  "close",

  () => {

    resetSlots();

    selectedAppointment = null;

    $("appointment-details").replaceChildren();

    $("appointment-actions").replaceChildren();

    $("new-dentist").replaceChildren();

    $("reschedule-form").hidden = true;

    $("dialog-message").textContent = "";

  }

);

renderTitle();
