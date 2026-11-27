
"use strict";

const SERVICES = [
  "Preventive care",
  "Cosmetic dentistry",
  "Orthodontics",
  "Restorative care",
  "Children’s dentistry",
  "Dental consultation"
];

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

const $ = id => document.getElementById(id);

let token = "";
let sessionVersion = 0;
let dentists = [];
let appointments = [];

let selectedDentistId = null;
let selectedAppointmentId = null;

let currentView = "dentists";
let busy = false;
let toastTimer;

// ========================================
// DOM HELPERS
// ========================================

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

function notify(message, error = false) {
  clearTimeout(toastTimer);

  const toast = $("toast");

  toast.textContent = message;

  toast.className = error
    ? "toast error"
    : "toast";

  toast.hidden = false;

  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 5500);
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

function formatTime(time) {
  if (!time) return "";

  const [hour, minute] = time.split(":").map(Number);

  return `${hour % 12 || 12}:${String(minute)
    .padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

function getDentist(id) {
  return dentists.find(d => d.id === id);
}

function closeDialogs() {
  document.querySelectorAll("dialog[open]")
    .forEach(dialog => dialog.close());
}

// ========================================
// API CONNECTION
// ========================================

async function api(path, options = {}) {

  const version = sessionVersion;

  const response = await fetch(
    "/api/admin" + path,
    {
      ...options,

      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
        ...(options.headers || {})
      },

      cache: "no-store"
    }
  );

  if (version !== sessionVersion) {
    throw new Error("Session ended.");
  }

  if (response.status === 401) {
    logout();

    throw new Error(
      "Invalid access key or expired session."
    );
  }

  const contentType =
    response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    throw new Error(
      "Admin API unavailable. Use the live Cloudflare website."
    );
  }

  const data = await response.json();

  if (version !== sessionVersion) {
    throw new Error("Session ended.");
  }

  if (!response.ok || !data.success) {
    throw new Error(
      data.error || "Request failed."
    );
  }

  return data;
}

// ========================================
// AUTHENTICATION
// ========================================

$("login-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const key = $("access-key").value.trim();

    if (!/^[a-f0-9]{64}$/.test(key)) {

      $("login-message").textContent =
        "Enter a valid 64-character access key.";

      return;
    }

    sessionVersion++;
    token = key;

    const version = sessionVersion;

    $("login-button").disabled = true;

    $("login-message").textContent =
      "Signing in...";

    try {

      await api("/session");

      if (version !== sessionVersion) return;

      $("access-key").value = "";

      $("login-screen").hidden = true;

      $("dashboard").hidden = false;

      $("login-message").textContent = "";

      await refreshData();

    } catch (error) {

      if ($("login-screen").hidden) {
        notify(error.message, true);
      } else {
        $("login-message").textContent =
          error.message;
      }

    } finally {

      $("login-button").disabled = false;
    }
  }
);

function logout() {

  sessionVersion++;

  token = "";

  dentists = [];
  appointments = [];

  selectedDentistId = null;
  selectedAppointmentId = null;

  closeDialogs();

  document.querySelectorAll("form")
    .forEach(form => form.reset());

  $("dentist-list").replaceChildren();
  $("appointment-list").replaceChildren();
  $("service-options").replaceChildren();
  $("schedule-fields").replaceChildren();
  $("leave-list").replaceChildren();
  $("reassign-summary").replaceChildren();
  $("reassign-dentist").replaceChildren();

  $("services-name").textContent = "";
  $("schedule-name").textContent = "";
  $("leave-name").textContent = "";

  $("dashboard-message").textContent = "";
  $("login-message").textContent = "";

  $("total-dentists").textContent = "0";
  $("active-dentists").textContent = "0";
  $("inactive-dentists").textContent = "0";
  $("leave-dentists").textContent = "0";

  clearTimeout(toastTimer);

  $("toast").hidden = true;
  $("toast").textContent = "";

  $("dashboard").hidden = true;
  $("login-screen").hidden = false;

  $("access-key").focus();
}

$("logout").addEventListener("click", logout);

// ========================================
// LOAD DASHBOARD DATA
// ========================================

async function refreshData() {

  const version = sessionVersion;

  $("dashboard-message").textContent =
    "Refreshing clinic data...";

  try {

    const [dentistData, appointmentData] =
      await Promise.all([
        api("/dentists"),
        api("/appointments")
      ]);

    if (version !== sessionVersion) return;

    dentists = dentistData.dentists;
    appointments = appointmentData.appointments;

    renderStats();
    renderDentists();
    renderAppointments();

    $("dashboard-message").textContent =
      "Clinic data is up to date.";

  } catch (error) {

    if (version !== sessionVersion) return;

    $("dashboard-message").textContent =
      "Unable to refresh clinic data.";

    notify(error.message, true);
  }
}

$("refresh").addEventListener(
  "click",
  refreshData
);

// ========================================
// STATISTICS
// ========================================

function visibleDentists() {
  return dentists.filter(
    d => d.id !== "dentist-legacy"
  );
}

function renderStats() {

  const records = visibleDentists();

  $("total-dentists").textContent =
    records.length;

  $("active-dentists").textContent =
    records.filter(
      d => Number(d.is_active) === 1
    ).length;

  $("inactive-dentists").textContent =
    records.filter(
      d => Number(d.is_active) === 0
    ).length;

  $("leave-dentists").textContent =
    records.filter(d =>
      d.unavailable_dates.some(
        leave =>
          leave.unavailable_date === todayManila()
      )
    ).length;
}

// ========================================
// RENDER DENTIST CARDS
// ========================================

function renderDentists() {

  const container = $("dentist-list");

  container.replaceChildren();

  const search = $("dentist-search")
    .value.trim().toLowerCase();

  const records = visibleDentists().filter(
    dentist =>
      `${dentist.full_name} ${dentist.specialty}`
        .toLowerCase()
        .includes(search)
  );

  if (!records.length) {

    container.append(
      el("p", "No dentists found.", "muted")
    );

    return;
  }

  for (const dentist of records) {

    const card = el("article", undefined, "dentist-card");

    const header = el(
      "div",
      undefined,
      "dentist-header"
    );

    const initials = dentist.full_name
      .replace(/^Dr\.\s*/i, "")
      .split(/\s+/)
      .slice(0, 2)
      .map(word => word[0])
      .join("");

    const avatar = el(
      "div",
      initials,
      "avatar"
    );

    if (dentist.image_url) {

      try {

        const url = new URL(dentist.image_url);

        if (url.protocol === "https:") {

          const image = el("img");

          image.src = url.href;
          image.alt = "";
          image.loading = "lazy";
          image.referrerPolicy = "no-referrer";

          image.addEventListener("error", () => {
            avatar.textContent = initials;
          });

          avatar.replaceChildren(image);
        }

      } catch {
        // Keep the initials fallback.
      }
    }

    const details = el(
      "div",
      undefined,
      "dentist-name"
    );

    details.append(
      el("h3", dentist.full_name),
      el("p", dentist.specialty, "muted")
    );

    const active =
      Number(dentist.is_active) === 1;

    const status = el(
      "span",
      active ? "Active" : "Inactive",
      active ? "status active-status" : "status inactive-status"
    );

    header.append(avatar, details, status);

    const description = el(
      "p",
      dentist.description || "No description.",
      "description"
    );

    const services = el(
      "div",
      undefined,
      "service-tags"
    );

    for (const service of dentist.services) {
      services.append(
        el("span", service, "service-tag")
      );
    }

    if (!dentist.services.length) {
      services.append(
        el("span", "No assigned services", "muted")
      );
    }

    const days = el(
      "div",
      undefined,
      "working-days"
    );

    for (const day of [1, 2, 3, 4, 5, 6, 0]) {

      const schedule = dentist.schedules.find(
        s => Number(s.day_of_week) === day
      );

      const working =
        Number(schedule?.is_available) === 1;

      const chip = el(
        "span",
        DAYS[day].slice(0, 3),
        working ? "day working" : "day"
      );

      if (working) {

        chip.title =
          `${schedule.start_time} – ${schedule.end_time}`;

      } else {

        chip.title = "Not working";
      }

      days.append(chip);
    }

    const leaveCount = dentist.unavailable_dates
      .filter(
        leave =>
          leave.unavailable_date >= todayManila()
      ).length;

    const leaveText = el(
      "p",
      `${leaveCount} upcoming leave date(s)`,
      "muted"
    );

    const actions = el(
      "div",
      undefined,
      "card-actions"
    );

    actions.append(

      button("Edit profile", () =>
        openProfile(dentist.id)
      ),

      button("Services", () =>
        openServices(dentist.id)
      ),

      button("Working hours", () =>
        openSchedule(dentist.id)
      ),

      button("Manage leave", () =>
        openLeave(dentist.id)
      )

    );

    card.append(
      header,
      description,
      services,
      days,
      leaveText,
      actions
    );

    container.append(card);
  }
}

$("dentist-search").addEventListener(
  "input",
  renderDentists
);

// ========================================
// PROFILE EDITOR
// ========================================

function openProfile(id = null) {

  selectedDentistId = id;

  const dentist = id
    ? getDentist(id)
    : null;

  $("profile-title").textContent =
    dentist ? "Edit dentist" : "Add dentist";

  $("full-name").value =
    dentist?.full_name || "";

  $("specialty").value =
    dentist?.specialty || "";

  $("description").value =
    dentist?.description || "";

  $("image-url").value =
    dentist?.image_url || "";

  $("active-status").value =
    String(dentist?.is_active ?? 1);

  $("profile-dialog").showModal();
}

$("add-dentist").addEventListener(
  "click",
  () => openProfile()
);

// ========================================
// MUTATION HELPER
// ========================================

async function mutate(path, method, body) {

  if (busy) return false;

  busy = true;

  const version = sessionVersion;

  const buttons = [
    ...document.querySelectorAll(
      "dialog button, #add-dentist"
    )
  ];

  const previousStates =
    buttons.map(b => b.disabled);

  buttons.forEach(b => b.disabled = true);

  try {

    const options = { method };

    if (body !== undefined) {
      options.body = JSON.stringify(body);
    }

    const data = await api(path, options);

    if (version !== sessionVersion) {
      return false;
    }

    notify(
      data.message || "Changes saved."
    );

    await refreshData();

    return version === sessionVersion;

  } catch (error) {

    if (version === sessionVersion) {
      notify(error.message, true);
    }

    return false;

  } finally {

    busy = false;

    buttons.forEach((b, i) => {
      b.disabled = previousStates[i];
    });
  }
}

$("profile-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const id = selectedDentistId;

    const body = {
      full_name: $("full-name").value,
      specialty: $("specialty").value,
      description: $("description").value,
      image_url: $("image-url").value,
      is_active: Number(
        $("active-status").value
      )
    };

    const success = await mutate(
      id
        ? "/dentists/" + encodeURIComponent(id)
        : "/dentists",
      id ? "PATCH" : "POST",
      body
    );

    if (success) {
      $("profile-dialog").close();
    }
  }
);

// ========================================
// SERVICE EDITOR
// ========================================

function openServices(id) {

  selectedDentistId = id;

  const dentist = getDentist(id);

  $("services-name").textContent =
    dentist.full_name;

  const container = $("service-options");

  container.replaceChildren();

  for (const service of SERVICES) {

    const label = el(
      "label",
      undefined,
      "checkbox-option"
    );

    const checkbox = el("input");

    checkbox.type = "checkbox";
    checkbox.value = service;
    checkbox.checked =
      dentist.services.includes(service);

    label.append(
      checkbox,
      el("span", service)
    );

    container.append(label);
  }

  $("services-dialog").showModal();
}

$("services-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const services = [
      ...$("service-options")
        .querySelectorAll("input:checked")
    ].map(input => input.value);

    const success = await mutate(

      "/dentists/" +
        encodeURIComponent(selectedDentistId) +
        "/services",

      "PUT",

      { services }

    );

    if (success) {
      $("services-dialog").close();
    }
  }
);

// ========================================
// SCHEDULE EDITOR
// ========================================

function scheduleField(
  labelText,
  name,
  value,
  step = 3600
) {

  const label = el("label");

  label.append(el("span", labelText));

  const input = el("input");

  input.type = "time";
  input.name = name;
  input.value = value || "";
  input.step = step;

  label.append(input);

  return label;
}

function openSchedule(id) {

  selectedDentistId = id;

  const dentist = getDentist(id);

  $("schedule-name").textContent =
    dentist.full_name;

  const fields = $("schedule-fields");

  fields.replaceChildren();

  for (const day of [1, 2, 3, 4, 5, 6, 0]) {

    const existing = dentist.schedules.find(
      s => Number(s.day_of_week) === day
    );

    const row = el(
      "div",
      undefined,
      "schedule-row"
    );

    row.dataset.day = String(day);

    const title = el(
      "label",
      undefined,
      "checkbox-option"
    );

    const enabled = el("input");

    enabled.type = "checkbox";
    enabled.name = "enabled";

    enabled.checked =
      Number(existing?.is_available) === 1;

    title.append(
      enabled,
      el("strong", DAYS[day])
    );

    const times = el(
      "div",
      undefined,
      "schedule-times"
    );

    times.append(

      scheduleField(
        "Start",
        "start",
        existing?.start_time || "09:00"
      ),

      scheduleField(
        "End",
        "end",
        existing?.end_time || "18:00"
      ),

      scheduleField(
        "Break start",
        "break-start",
        existing?.break_start || "",
        60
      ),

      scheduleField(
        "Break end",
        "break-end",
        existing?.break_end || "",
        60
      )

    );

    row.append(title, times);

    fields.append(row);
  }

  $("schedule-dialog").showModal();
}

$("schedule-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const schedules = [
      ...document.querySelectorAll(
        ".schedule-row"
      )
    ].map(row => {

      const input = name =>
        row.querySelector(
          `input[name="${name}"]`
        );

      return {
        day_of_week: Number(row.dataset.day),

        is_available:
          input("enabled").checked ? 1 : 0,

        start_time:
          input("start").value,

        end_time:
          input("end").value,

        break_start:
          input("break-start").value || null,

        break_end:
          input("break-end").value || null
      };
    });

    const success = await mutate(

      "/dentists/" +
        encodeURIComponent(selectedDentistId) +
        "/schedule",

      "PUT",

      { schedules }

    );

    if (success) {
      $("schedule-dialog").close();
    }
  }
);

// ========================================
// LEAVE MANAGEMENT
// ========================================

function renderLeaveList(id) {

  const dentist = getDentist(id);

  const container = $("leave-list");

  container.replaceChildren();

  if (!dentist) return;

  if (!dentist.unavailable_dates.length) {

    container.append(
      el("p", "No leave dates.", "muted")
    );

    return;
  }

  for (const leave of dentist.unavailable_dates) {

    const row = el(
      "div",
      undefined,
      "leave-row"
    );

    const info = el("div");

    info.append(
      el("strong", leave.unavailable_date),
      el("p", leave.reason || "Unavailable", "muted")
    );

    const remove = button(
      "Remove",
      async () => {

        if (
          !confirm(
            "Remove this unavailable date?"
          )
        ) return;

        const success = await mutate(

          "/dentists/" +
            encodeURIComponent(id) +
            "/leave?date=" +
            encodeURIComponent(
              leave.unavailable_date
            ),

          "DELETE"

        );

        if (success) {
          renderLeaveList(id);
        }
      },
      "danger-button"
    );

    row.append(info, remove);

    container.append(row);
  }
}

function openLeave(id) {

  selectedDentistId = id;

  const dentist = getDentist(id);

  $("leave-name").textContent =
    dentist.full_name;

  $("leave-form").reset();

  $("leave-date").min = todayManila();

  renderLeaveList(id);

  $("leave-dialog").showModal();
}

$("leave-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const id = selectedDentistId;

    const success = await mutate(

      "/dentists/" +
        encodeURIComponent(id) +
        "/leave",

      "POST",

      {
        unavailable_date: $("leave-date").value,
        reason: $("leave-reason").value
      }

    );

    if (success) {

      $("leave-form").reset();

      renderLeaveList(id);
    }
  }
);

// ========================================
// APPOINTMENT REASSIGNMENT
// ========================================

function renderAppointments() {

  const container = $("appointment-list");

  container.replaceChildren();

  const active = appointments.filter(
    appointment =>
      [
        "pending",
        "approved",
        "rescheduled"
      ].includes(appointment.status)
  );

  if (!active.length) {

    container.append(
      el("p", "No active appointments.", "muted")
    );

    return;
  }

  for (const appointment of active) {

    const card = el(
      "article",
      undefined,
      "appointment-card"
    );

    const info = el("div");

    info.append(

      el("h3", appointment.full_name),

      el("p", appointment.service),

      el(
        "p",
        appointment.dentist_name || "Unassigned",
        "muted"
      ),

      el(
        "p",
        appointment.preferred_date +
          " · " +
          formatTime(appointment.preferred_time),
        "muted"
      )

    );

    const actions = el(
      "div",
      undefined,
      "appointment-actions"
    );

    actions.append(

      el(
        "span",
        appointment.status,
        "status appointment-status"
      ),

      button(
        "Reassign",
        () => openReassign(appointment.id),
        "primary"
      )

    );

    card.append(info, actions);

    container.append(card);
  }
}

function openReassign(id) {

  selectedAppointmentId = id;

  const appointment = appointments.find(
    a => a.id === id
  );

  if (!appointment) return;

  const summary = $("reassign-summary");

  summary.replaceChildren(

    el("h3", appointment.full_name),

    el("p", appointment.service),

    el(
      "p",
      appointment.preferred_date +
        " · " +
        formatTime(appointment.preferred_time)
    ),

    el(
      "p",
      "Current dentist: " +
        (appointment.dentist_name || "Unassigned"),
      "muted"
    )

  );

  const select = $("reassign-dentist");

  select.replaceChildren();

  const placeholder = el(
    "option",
    "Select an eligible dentist"
  );

  placeholder.value = "";

  select.append(placeholder);

  const eligible = visibleDentists().filter(
    dentist =>

      Number(dentist.is_active) === 1 &&

      dentist.services.includes(
        appointment.service
      ) &&

      dentist.id !== appointment.dentist_id
  );

  for (const dentist of eligible) {

    const option = el(
      "option",
      dentist.full_name
    );

    option.value = dentist.id;

    select.append(option);
  }

  if (!eligible.length) {

    notify(
      "No other active dentists provide this service.",
      true
    );

    return;
  }

  $("reassign-dialog").showModal();
}

$("reassign-form").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const dentistId = $("reassign-dentist").value;

    if (!dentistId) return;

    const success = await mutate(

      "/appointments/" +
        encodeURIComponent(selectedAppointmentId) +
        "/reassign",

      "PATCH",

      { dentist_id: dentistId }

    );

    if (success) {
      $("reassign-dialog").close();
    }
  }
);

// ========================================
// SIDEBAR NAVIGATION
// ========================================

function showView(view) {

  currentView = view;

  $("dentists-view").hidden =
    view !== "dentists";

  $("reassign-view").hidden =
    view !== "reassign";

  $("add-dentist").hidden =
    view !== "dentists";

  $("page-title").textContent =
    view === "dentists"
      ? "Dentist management"
      : "Appointment reassignment";

  document.querySelectorAll("[data-view]")
    .forEach(node => {

      const active =
        node.dataset.view === view;

      node.classList.toggle("active", active);

      node.setAttribute(
        "aria-pressed",
        String(active)
      );
    });
}

document.querySelectorAll("[data-view]")
  .forEach(node => {

    node.addEventListener(
      "click",
      () => showView(node.dataset.view)
    );
  });

document.querySelectorAll("[data-close]")
  .forEach(node => {

    node.addEventListener(
      "click",
      () => {

        if (!busy) {
          $(node.dataset.close).close();
        }
      }
    );
  });

document.querySelectorAll("dialog")
  .forEach(dialog => {
    dialog.addEventListener("cancel", event => {
      if (busy) event.preventDefault();
    });
  });

showView(currentView);
