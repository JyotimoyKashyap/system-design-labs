/* ==========================================================================
   Hotel Booking LLD — Flow Tester Client
   Pure vanilla JS, zero dependencies, talks directly to same-origin /api/*
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "hotel-lld-flow-tester-v1";
  const TABS = ["setup", "search", "book", "pay", "cancel"];

  const defaultState = () => ({
    users: [],
    owners: [],
    properties: [], // { propertyId, ownerId, name, city, locality, roomTypes: [{ roomTypeId, name, totalInventory }] }
    bookings: [],   // { bookingId, userId, propertyId, roomTypeId, status, checkIn, checkOut, roomsBooked, totalAmount, guests }
    lastPayment: null, // { bookingId, method, idempotencyKey, details }
    lastSearch: null
  });

  let state = loadState();
  let httpLog = [];
  let activeLogIndex = 0;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return { ...defaultState(), ...JSON.parse(raw) };
    } catch (_) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function esc(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function shortId(id) {
    if (!id) return "—";
    return id.length > 12 ? id.slice(0, 8) + "…" : id;
  }

  function uuid() {
    if (crypto && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "key-" + Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
  }

  function offsetDate(daysFromToday) {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function money(val) {
    if (val === null || val === undefined || val === "") return "—";
    const num = Number(val);
    if (Number.isNaN(num)) return String(val);
    return "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function statusBadgeClass(status) {
    if (status === "CONFIRMED" || status === "SUCCESS") return "badge badge-success";
    if (status === "PAYMENT_FAILED" || status === "FAILED" || status === "CANCELLED") return "badge badge-danger";
    if (status === "PAYMENT_PROCESSING" || status === "PENDING") return "badge badge-accent";
    return "badge badge-info";
  }

  function httpBadgeClass(code) {
    if (code >= 200 && code < 300) return "badge badge-success";
    if (code >= 400) return "badge badge-danger";
    return "badge";
  }

  function showNotice(message, type = "info") {
    const el = document.getElementById("statusNotice");
    el.hidden = false;
    el.className = `status-notice is-${type}`;
    el.innerHTML = `<span>${esc(message)}</span><button type="button" class="btn btn-outline btn-sm" id="dismissNoticeBtn">Dismiss</button>`;
    document.getElementById("dismissNoticeBtn").onclick = () => { el.hidden = true; };
  }

  // =========================================================================
  // Theme Toggle (per Modern Web Guidance dark-mode-toggle)
  // =========================================================================
  function initThemeToggle() {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const btn = document.getElementById("btnThemeToggle");
    const osDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");

    btn.addEventListener("click", () => {
      const stored = safeGetTheme();
      const osScheme = osDarkQuery.matches ? "dark" : "light";
      const rendered = stored || osScheme;
      const target = rendered === "dark" ? "light" : "dark";

      try {
        if (target === osScheme) {
          localStorage.removeItem("color-scheme");
          meta.content = "light dark";
        } else {
          localStorage.setItem("color-scheme", target);
          meta.content = target;
        }
      } catch (_) {
        meta.content = target;
      }
    });

    window.addEventListener("storage", (e) => {
      if (e.key === "color-scheme") {
        meta.content = (e.newValue === "light" || e.newValue === "dark") ? e.newValue : "light dark";
      }
    });
  }

  function safeGetTheme() {
    try {
      const v = localStorage.getItem("color-scheme");
      return (v === "light" || v === "dark") ? v : null;
    } catch (_) {
      return null;
    }
  }

  // =========================================================================
  // Accessible Tabs (roving tabindex + arrow keys)
  // =========================================================================
  function switchTab(tabId, focusTab = false) {
    TABS.forEach((name) => {
      const btn = document.getElementById(`tab-${name}`);
      const panel = document.getElementById(`panel-${name}`);
      const active = name === tabId;
      btn.setAttribute("aria-selected", String(active));
      btn.setAttribute("tabindex", active ? "0" : "-1");
      panel.hidden = !active;
      if (active && focusTab) btn.focus();
    });
    if (tabId === "pay") syncPaySummary();
    if (tabId === "cancel") syncCancelPreview();
  }

  function initTabs() {
    TABS.forEach((name, idx) => {
      const btn = document.getElementById(`tab-${name}`);
      btn.addEventListener("click", () => switchTab(name));
      btn.addEventListener("keydown", (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = (idx + 1) % TABS.length;
        else if (e.key === "ArrowLeft") next = (idx - 1 + TABS.length) % TABS.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = TABS.length - 1;
        if (next !== null) {
          e.preventDefault();
          switchTab(TABS[next], true);
        }
      });
    });
  }

  // =========================================================================
  // Fetch Wrapper + HTTP Inspector
  // =========================================================================
  async function apiCall(method, path, body = undefined) {
    const start = performance.now();
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }

    let status = 0;
    let data = null;
    let ok = false;

    try {
      const res = await fetch(path, opts);
      status = res.status;
      ok = res.ok;
      const text = await res.text();
      try {
        data = text ? JSON.parse(text) : null;
      } catch (_) {
        data = { raw: text };
      }
    } catch (err) {
      data = { error: "Network error — is Spring Boot running on :8080?", detail: err.message };
    }

    const ms = Math.round(performance.now() - start);
    const entry = {
      time: new Date().toLocaleTimeString(),
      method,
      path,
      status,
      ok,
      ms,
      requestBody: body,
      responseBody: data
    };
    httpLog.unshift(entry);
    if (httpLog.length > 30) httpLog.pop();
    activeLogIndex = 0;
    renderInspector();

    return entry;
  }

  function renderInspector() {
    document.getElementById("inspectorCount").textContent = `${httpLog.length} request(s)`;
    const latestEl = document.getElementById("inspectorLatest");
    const historyEl = document.getElementById("inspectorHistory");

    if (httpLog.length === 0) {
      latestEl.innerHTML = `<div class="empty-state compact">Every API call made in the tabs above appears here with status code, latency, request body, and response JSON.</div>`;
      historyEl.innerHTML = "";
      return;
    }

    const active = httpLog[activeLogIndex] || httpLog[0];
    const reqJson = active.requestBody !== undefined
      ? JSON.stringify(active.requestBody, null, 2)
      : "(no request body)";
    const resJson = JSON.stringify(active.responseBody, null, 2);

    latestEl.innerHTML = `
      <div class="http-detail-head">
        <span class="method-pill">${esc(active.method)}</span>
        <span>${esc(active.path)}</span>
        <span class="${httpBadgeClass(active.status)}">${active.status || "ERR"}</span>
        <span class="mono-meta">${active.ms} ms · ${esc(active.time)}</span>
      </div>
      <div class="http-json-grid">
        <div>
          <div class="code-label">Request JSON</div>
          <pre class="code-well">${esc(reqJson)}</pre>
        </div>
        <div>
          <div class="code-label">Response JSON</div>
          <pre class="code-well">${esc(resJson)}</pre>
        </div>
      </div>
    `;

    historyEl.innerHTML = httpLog.map((item, i) => `
      <button type="button" class="history-row ${i === activeLogIndex ? "is-active" : ""}" data-log-index="${i}">
        <span class="history-left">
          <span class="method-pill">${esc(item.method)}</span>
          <span>${esc(item.path)}</span>
        </span>
        <span class="history-left">
          <span class="${httpBadgeClass(item.status)}">${item.status || "ERR"}</span>
          <span class="mono-meta">${item.ms}ms</span>
        </span>
      </button>
    `).join("");

    historyEl.querySelectorAll("[data-log-index]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeLogIndex = Number(btn.dataset.logIndex);
        renderInspector();
      });
    });
  }

  // =========================================================================
  // Session Ledger + Dropdown Synchronization
  // =========================================================================
  function upsertBooking(booking) {
    const idx = state.bookings.findIndex((b) => b.bookingId === booking.bookingId);
    if (idx >= 0) {
      state.bookings[idx] = { ...state.bookings[idx], ...booking };
    } else {
      state.bookings.unshift(booking);
    }
    saveState();
    renderLedgerAndSelects();
  }

  function renderLedgerAndSelects() {
    // Counts
    document.getElementById("countUsers").textContent = state.users.length;
    document.getElementById("countProps").textContent = state.properties.length;
    document.getElementById("countBookings").textContent = state.bookings.length;

    // Users list
    const uEl = document.getElementById("ledgerUsers");
    uEl.innerHTML = state.users.length === 0
      ? `<div class="ledger-empty">No users yet.</div>`
      : state.users.map((u) => `
        <div class="ledger-item">
          <div class="ledger-item-top"><strong>${esc(u.name)}</strong><span class="badge">USER</span></div>
          <div class="ledger-id">${esc(u.email)}</div>
          <div class="ledger-id">${esc(shortId(u.userId))}</div>
        </div>
      `).join("");

    // Owners & properties list
    const oEl = document.getElementById("ledgerOwners");
    if (state.owners.length === 0) {
      oEl.innerHTML = `<div class="ledger-empty">No owners/properties yet.</div>`;
    } else {
      oEl.innerHTML = state.owners.map((o) => {
        const props = state.properties.filter((p) => p.ownerId === o.ownerId);
        const propHtml = props.map((p) => `
          <div class="ledger-id" style="padding-left:8px; border-left:2px solid var(--border-muted); margin-top:4px;">
            <strong style="color:var(--ink-primary)">${esc(p.name)}</strong> · ${esc(p.city || "")} (${p.roomTypes.length} rt)
          </div>
        `).join("");
        return `
          <div class="ledger-item">
            <div class="ledger-item-top"><strong>${esc(o.name)}</strong><span class="badge badge-accent">${props.length} prop</span></div>
            <div class="ledger-id">${esc(shortId(o.ownerId))}</div>
            ${propHtml}
          </div>
        `;
      }).join("");
    }

    // Bookings list (clickable to jump to Pay/Cancel)
    const bEl = document.getElementById("ledgerBookings");
    bEl.innerHTML = state.bookings.length === 0
      ? `<div class="ledger-empty">No bookings yet.</div>`
      : state.bookings.map((b) => `
        <button type="button" class="ledger-item ledger-item-btn" data-select-booking="${esc(b.bookingId)}">
          <div class="ledger-item-top">
            <strong class="mono">${esc(shortId(b.bookingId))}</strong>
            <span class="${statusBadgeClass(b.status)}">${esc(b.status)}</span>
          </div>
          <div class="ledger-id">${esc(b.checkIn)} → ${esc(b.checkOut)} · ${money(b.totalAmount)}</div>
        </button>
      `).join("");

    bEl.querySelectorAll("[data-select-booking]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.selectBooking;
        document.getElementById("lookupBookingId").value = id;
        document.getElementById("payBookingSelect").value = id;
        document.getElementById("cancelBookingSelect").value = id;
        const found = state.bookings.find((b) => b.bookingId === id);
        if (found && (found.status === "PENDING_PAYMENT" || found.status === "PAYMENT_PROCESSING")) {
          switchTab("pay");
        } else {
          switchTab("cancel");
        }
      });
    });

    // Sync dropdowns while preserving current selection where possible
    syncSelect("propOwnerSelect", state.owners.map((o) => ({ value: o.ownerId, label: `${o.name} (${shortId(o.ownerId)})` })), "Create an owner first");
    syncSelect("bookUserSelect", state.users.map((u) => ({ value: u.userId, label: `${u.name} (${shortId(u.userId)})` })), "Create a user first");
    syncSelect("bookPropertySelect", state.properties.map((p) => ({ value: p.propertyId, label: `${p.name} — ${p.city}` })), "Onboard a property first");
    syncBookRoomTypes();

    const bookingOpts = state.bookings.map((b) => ({
      value: b.bookingId,
      label: `${shortId(b.bookingId)} · ${b.status} · ${money(b.totalAmount)} (${b.checkIn})`
    }));
    syncSelect("payBookingSelect", bookingOpts, "Create a booking first");
    syncSelect("cancelBookingSelect", bookingOpts, "Create a booking first");

    syncPaySummary();
    syncCancelPreview();
  }

  function syncSelect(id, options, emptyLabel) {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    if (options.length === 0) {
      el.innerHTML = `<option value="">${esc(emptyLabel)}</option>`;
      return;
    }
    el.innerHTML = options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
    if (options.some((o) => o.value === prev)) {
      el.value = prev;
    }
  }

  function syncBookRoomTypes() {
    const propId = document.getElementById("bookPropertySelect").value;
    const prop = state.properties.find((p) => p.propertyId === propId);
    const opts = prop
      ? prop.roomTypes.map((rt) => ({
        value: rt.roomTypeId,
        label: `${rt.name} (inv: ${rt.totalInventory}${rt.maxGuests ? `, max ${rt.maxGuests}g` : ""})`
      }))
      : [];
    syncSelect("bookRoomTypeSelect", opts, "No room types");
    updateBookCapacityMeta();
  }

  function updateBookCapacityMeta() {
    const propId = document.getElementById("bookPropertySelect").value;
    const rtId = document.getElementById("bookRoomTypeSelect").value;
    const prop = state.properties.find((p) => p.propertyId === propId);
    const rt = prop?.roomTypes.find((r) => r.roomTypeId === rtId);
    const guestCount = document.querySelectorAll("#guestRows .guest-row").length;
    const rooms = Number(document.getElementById("bookRooms").value) || 1;
    const meta = document.getElementById("bookCapacityMeta");
    if (rt?.maxGuests) {
      meta.textContent = `${guestCount} guest(s) / max ${rooms * rt.maxGuests}`;
    } else {
      meta.textContent = `${guestCount} guest(s)`;
    }
  }

  // =========================================================================
  // Dynamic Rows: Room Types & Guests
  // =========================================================================
  function addRoomTypeRow(preset = {}) {
    const container = document.getElementById("roomTypeRows");
    const row = document.createElement("div");
    row.className = "dynamic-row room-row";
    row.innerHTML = `
      <label class="field">
        <span class="field-label">Room Name</span>
        <input data-rt="name" type="text" required value="${esc(preset.name || "Deluxe King")}" />
      </label>
      <label class="field">
        <span class="field-label">Max Guests</span>
        <input data-rt="maxGuests" type="number" min="1" required value="${esc(preset.maxGuests ?? 2)}" />
      </label>
      <label class="field">
        <span class="field-label">Inventory</span>
        <input data-rt="totalInventory" type="number" min="1" required value="${esc(preset.totalInventory ?? 3)}" />
      </label>
      <label class="field">
        <span class="field-label">Price / Night</span>
        <input data-rt="basePricePerNight" type="number" min="0.01" step="0.01" required value="${esc(preset.basePricePerNight ?? 4000)}" />
      </label>
      <label class="field">
        <span class="field-label">Amenities (comma)</span>
        <input data-rt="amenities" type="text" value="${esc(preset.amenities || "AC,TV,WIFI")}" />
      </label>
      <button type="button" class="btn btn-outline btn-sm" data-remove-row>✕</button>
    `;
    row.querySelector("[data-remove-row]").addEventListener("click", () => {
      if (container.children.length > 1) row.remove();
    });
    container.appendChild(row);
  }

  function addGuestRow(preset = {}) {
    const container = document.getElementById("guestRows");
    const row = document.createElement("div");
    row.className = "dynamic-row guest-row";
    row.innerHTML = `
      <label class="field">
        <span class="field-label">Guest Name</span>
        <input data-g="name" type="text" required value="${esc(preset.name || "Aarav Mehta")}" />
      </label>
      <label class="field">
        <span class="field-label">Email</span>
        <input data-g="email" type="email" value="${esc(preset.email ?? "")}" placeholder="Optional for co-guest" />
      </label>
      <label class="field">
        <span class="field-label">Phone</span>
        <input data-g="phone" type="tel" value="${esc(preset.phone ?? "")}" placeholder="Optional for co-guest" />
      </label>
      <label class="chip-check" style="margin-bottom:1px;">
        <input data-g="isPrimary" type="checkbox" ${preset.isPrimary ? "checked" : ""} /> Primary
      </label>
      <button type="button" class="btn btn-outline btn-sm" data-remove-guest>✕</button>
    `;
    row.querySelector("[data-remove-guest]").addEventListener("click", () => {
      if (container.children.length > 1) {
        row.remove();
        updateBookCapacityMeta();
      }
    });
    container.appendChild(row);
    updateBookCapacityMeta();
  }

  // =========================================================================
  // 01 · Setup Handlers + Seed Sample Data
  // =========================================================================
  document.getElementById("formUser").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await apiCall("POST", "/api/users", {
      name: fd.get("name"),
      email: fd.get("email"),
      phone: fd.get("phone")
    });
    if (res.ok && res.responseBody?.userId) {
      state.users.unshift({ ...res.responseBody });
      saveState();
      renderLedgerAndSelects();
      showNotice(`Created user "${res.responseBody.name}" (${shortId(res.responseBody.userId)}).`, "success");
    } else {
      showNotice(`User creation failed (${res.status}): ${res.responseBody?.message || "check inspector"}`, "error");
    }
  });

  document.getElementById("formOwner").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await apiCall("POST", "/api/owners", {
      name: fd.get("name"),
      email: fd.get("email"),
      phone: fd.get("phone")
    });
    if (res.ok && res.responseBody?.ownerId) {
      state.owners.unshift({ ...res.responseBody });
      saveState();
      renderLedgerAndSelects();
      showNotice(`Created owner "${res.responseBody.name}" (${shortId(res.responseBody.ownerId)}).`, "success");
    } else {
      showNotice(`Owner creation failed (${res.status}): ${res.responseBody?.message || "check inspector"}`, "error");
    }
  });

  document.getElementById("formProperty").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const ownerId = fd.get("ownerId");
    if (!ownerId) {
      showNotice("Create or select an owner first.", "error");
      return;
    }

    const amenities = [...document.querySelectorAll("#propAmenityChips input:checked")].map((i) => i.value);
    const roomTypes = [...document.querySelectorAll("#roomTypeRows .room-row")].map((row) => ({
      name: row.querySelector('[data-rt="name"]').value.trim(),
      maxGuests: Number(row.querySelector('[data-rt="maxGuests"]').value),
      totalInventory: Number(row.querySelector('[data-rt="totalInventory"]').value),
      basePricePerNight: Number(row.querySelector('[data-rt="basePricePerNight"]').value),
      amenities: row.querySelector('[data-rt="amenities"]').value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    }));

    const payload = {
      name: fd.get("name"),
      starRating: Number(fd.get("starRating")),
      address: {
        street_address: fd.get("streetAddress"),
        landmark: fd.get("landmark") || null,
        locality: fd.get("locality") || null,
        city: fd.get("city"),
        pincode: fd.get("pincode")
      },
      amenities,
      roomTypes
    };

    const res = await apiCall("POST", `/api/owners/${encodeURIComponent(ownerId)}/properties`, payload);
    if (res.ok && res.responseBody?.propertyId) {
      const rtMeta = (res.responseBody.roomTypes || []).map((rt, idx) => ({
        ...rt,
        maxGuests: roomTypes[idx]?.maxGuests,
        basePricePerNight: roomTypes[idx]?.basePricePerNight
      }));
      state.properties.unshift({
        propertyId: res.responseBody.propertyId,
        ownerId: res.responseBody.ownerId,
        name: res.responseBody.name,
        city: String(fd.get("city")).trim().toLowerCase(),
        locality: String(fd.get("locality") || "").trim().toLowerCase(),
        roomTypes: rtMeta
      });
      saveState();
      renderLedgerAndSelects();
      showNotice(`Onboarded "${res.responseBody.name}" with ${rtMeta.length} room type(s).`, "success");
    } else {
      showNotice(`Onboarding failed (${res.status}): ${res.responseBody?.message || "check inspector"}`, "error");
    }
  });

  document.getElementById("btnSeedData").addEventListener("click", async () => {
    const btn = document.getElementById("btnSeedData");
    btn.disabled = true;
    const tag = Date.now().toString().slice(-5);

    try {
      const userRes = await apiCall("POST", "/api/users", {
        name: "Aarav Mehta",
        email: `aarav.${tag}@example.com`,
        phone: "+91-9876543210"
      });
      if (!userRes.ok) throw new Error(userRes.responseBody?.message || "User seed failed");
      state.users.unshift(userRes.responseBody);

      const chainRes = await apiCall("POST", "/api/owners", {
        name: "Deccan Hospitality Group",
        email: `deccan.${tag}@hotels.com`,
        phone: "+91-9123456780"
      });
      if (!chainRes.ok) throw new Error(chainRes.responseBody?.message || "Chain owner seed failed");
      state.owners.unshift(chainRes.responseBody);

      const soloRes = await apiCall("POST", "/api/owners", {
        name: "Casa Goa Boutique",
        email: `casagoa.${tag}@hotels.com`,
        phone: "+91-9988776655"
      });
      if (!soloRes.ok) throw new Error(soloRes.responseBody?.message || "Solo owner seed failed");
      state.owners.unshift(soloRes.responseBody);

      const seeds = [
        {
          ownerId: chainRes.responseBody.ownerId,
          payload: {
            name: "The Banyan Courtyard",
            starRating: 5,
            address: { street_address: "12 Road No. 1", landmark: "KBR Park", locality: "Banjara Hills", city: "Hyderabad", pincode: "500034" },
            amenities: ["WIFI", "POOL", "PARKING", "SPA"],
            roomTypes: [
              { name: "Deluxe King", maxGuests: 2, totalInventory: 3, basePricePerNight: 4500, amenities: ["AC", "WIFI"] },
              { name: "Executive Suite", maxGuests: 4, totalInventory: 1, basePricePerNight: 9500, amenities: ["AC", "BATHTUB", "WIFI"] }
            ]
          }
        },
        {
          ownerId: chainRes.responseBody.ownerId,
          payload: {
            name: "Cyberport Residency",
            starRating: 4,
            address: { street_address: "44 Mindspace Rd", landmark: "Metro Station", locality: "Hitec City", city: "Hyderabad", pincode: "500081" },
            amenities: ["WIFI", "GYM", "PARKING", "BREAKFAST"],
            roomTypes: [
              { name: "Business Twin", maxGuests: 2, totalInventory: 2, basePricePerNight: 3200, amenities: ["AC", "DESK"] }
            ]
          }
        },
        {
          ownerId: soloRes.responseBody.ownerId,
          payload: {
            name: "Casa Goa Palms",
            starRating: 4,
            address: { street_address: "7 Beach Lane", landmark: "Calangute Circle", locality: "Calangute", city: "Goa", pincode: "403516" },
            amenities: ["WIFI", "POOL", "BREAKFAST"],
            roomTypes: [
              { name: "Sea Breeze Villa", maxGuests: 3, totalInventory: 2, basePricePerNight: 6800, amenities: ["BALCONY", "AC"] }
            ]
          }
        }
      ];

      for (const s of seeds) {
        const pr = await apiCall("POST", `/api/owners/${encodeURIComponent(s.ownerId)}/properties`, s.payload);
        if (pr.ok && pr.responseBody?.propertyId) {
          state.properties.unshift({
            propertyId: pr.responseBody.propertyId,
            ownerId: pr.responseBody.ownerId,
            name: pr.responseBody.name,
            city: s.payload.address.city.toLowerCase(),
            locality: s.payload.address.locality.toLowerCase(),
            roomTypes: pr.responseBody.roomTypes.map((rt, idx) => ({
              ...rt,
              maxGuests: s.payload.roomTypes[idx].maxGuests,
              basePricePerNight: s.payload.roomTypes[idx].basePricePerNight
            }))
          });
        }
      }

      saveState();
      renderLedgerAndSelects();
      document.getElementById("searchQ").value = "Hyderabad";
      switchTab("search");
      await runSearch();
      showNotice("Seeded 1 user, 2 owners (chain + standalone), and 3 properties. Ready to book!", "success");
    } catch (err) {
      showNotice(`Seed failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  });

  // =========================================================================
  // 02 · Search Handler
  // =========================================================================
  async function runSearch() {
    const form = document.getElementById("formSearch");
    const fd = new FormData(form);
    const params = new URLSearchParams();
    params.set("q", String(fd.get("q") || "").trim());
    params.set("from", String(fd.get("from") || ""));
    params.set("to", String(fd.get("to") || ""));
    params.set("guests", String(fd.get("guests") || "1"));

    const minPrice = fd.get("minPrice");
    const maxPrice = fd.get("maxPrice");
    const starRating = fd.get("starRating");
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    if (starRating) params.set("starRating", starRating);

    const amenities = [...document.querySelectorAll("#searchAmenityChips input:checked")].map((i) => i.value);
    if (amenities.length > 0) params.set("amenities", amenities.join(","));

    const extra = String(fd.get("extraFilter") || "").trim();
    if (extra && extra.includes("=")) {
      const [k, v] = extra.split("=", 2);
      if (k.trim()) params.set(k.trim(), (v || "").trim());
    }

    state.lastSearch = { q: fd.get("q"), from: fd.get("from"), to: fd.get("to"), guests: fd.get("guests") };
    saveState();

    const res = await apiCall("GET", `/api/search?${params.toString()}`);
    const container = document.getElementById("searchResults");

    if (!res.ok) {
      container.innerHTML = `<div class="callout">${esc(res.responseBody?.message || `Search failed (${res.status})`)}</div>`;
      return;
    }

    const props = res.responseBody?.properties || [];
    if (props.length === 0) {
      container.innerHTML = `<div class="empty-state">No available properties matched your criteria for <strong>${esc(fd.get("q"))}</strong> (${esc(fd.get("from"))} → ${esc(fd.get("to"))}).</div>`;
      return;
    }

    container.innerHTML = props.map((p) => {
      const rows = (p.availableRoomTypes || []).map((rt) => `
        <tr>
          <td><strong>${esc(rt.name)}</strong><div class="ledger-id">${esc(shortId(rt.roomTypeId))}</div></td>
          <td class="mono">${rt.maxGuests}</td>
          <td class="mono"><strong>${rt.availableRooms}</strong></td>
          <td class="mono">${money(rt.pricePerNight)}</td>
          <td class="mono"><strong>${money(rt.totalPrice)}</strong></td>
          <td style="text-align:right;">
            <button type="button" class="btn btn-primary btn-sm" data-book-room
              data-prop-id="${esc(p.propertyId)}"
              data-rt-id="${esc(rt.roomTypeId)}"
              data-from="${esc(fd.get("from"))}"
              data-to="${esc(fd.get("to"))}">
              Book →
            </button>
          </td>
        </tr>
      `).join("");

      const amenityBadges = (p.amenities || []).map((a) => `<span class="badge">${esc(a)}</span>`).join(" ");
      return `
        <article class="result-card">
          <div class="result-head">
            <div>
              <h3 class="result-title">${esc(p.name)}</h3>
              <p class="result-sub">
                ${"★".repeat(p.starRating)} · ${esc(p.address?.locality || "")}${p.address?.locality ? ", " : ""}${esc(p.address?.city || "")} · ${esc(p.address?.street_address || "")}
              </p>
            </div>
            <div class="chip-row">${amenityBadges}</div>
          </div>
          <div class="data-table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Room Type</th>
                  <th>Max Guests</th>
                  <th>Available</th>
                  <th>/ Night</th>
                  <th>Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </article>
      `;
    }).join("");

    container.querySelectorAll("[data-book-room]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("bookPropertySelect").value = btn.dataset.propId;
        syncBookRoomTypes();
        document.getElementById("bookRoomTypeSelect").value = btn.dataset.rtId;
        document.getElementById("bookCheckIn").value = btn.dataset.from;
        document.getElementById("bookCheckOut").value = btn.dataset.to;
        updateBookCapacityMeta();
        switchTab("book");
        showNotice("Pre-filled booking form from search result.", "info");
      });
    });
  }

  document.getElementById("formSearch").addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch();
  });

  // =========================================================================
  // 03 · Booking Handlers + Concurrency Race
  // =========================================================================
  function buildBookingPayload() {
    const guests = [...document.querySelectorAll("#guestRows .guest-row")].map((row) => ({
      name: row.querySelector('[data-g="name"]').value.trim(),
      email: row.querySelector('[data-g="email"]').value.trim() || null,
      phone: row.querySelector('[data-g="phone"]').value.trim() || null,
      isPrimary: row.querySelector('[data-g="isPrimary"]').checked
    }));

    return {
      userId: document.getElementById("bookUserSelect").value,
      propertyId: document.getElementById("bookPropertySelect").value,
      roomTypeId: document.getElementById("bookRoomTypeSelect").value,
      checkIn: document.getElementById("bookCheckIn").value,
      checkOut: document.getElementById("bookCheckOut").value,
      roomsRequested: Number(document.getElementById("bookRooms").value),
      guests
    };
  }

  document.getElementById("formBooking").addEventListener("submit", async (e) => {
    e.preventDefault();
    document.getElementById("bookRaceResult").hidden = true;
    const payload = buildBookingPayload();
    const res = await apiCall("POST", "/api/bookings", payload);
    if (res.ok && res.responseBody?.bookingId) {
      upsertBooking(res.responseBody);
      document.getElementById("payBookingSelect").value = res.responseBody.bookingId;
      document.getElementById("cancelBookingSelect").value = res.responseBody.bookingId;
      document.getElementById("lookupBookingId").value = res.responseBody.bookingId;
      showNotice(`Booking ${shortId(res.responseBody.bookingId)} created (${res.responseBody.status}) — rooms held.`, "success");
    } else {
      showNotice(`Booking failed (${res.status}): ${res.responseBody?.message || "check inspector"}`, "error");
    }
  });

  document.getElementById("btnRaceBookings").addEventListener("click", async () => {
    const payload = buildBookingPayload();
    if (!payload.userId || !payload.propertyId || !payload.roomTypeId) {
      showNotice("Select user, property, and room type first.", "error");
      return;
    }
    const [r1, r2] = await Promise.all([
      apiCall("POST", "/api/bookings", payload),
      apiCall("POST", "/api/bookings", payload)
    ]);
    if (r1.ok && r1.responseBody?.bookingId) upsertBooking(r1.responseBody);
    if (r2.ok && r2.responseBody?.bookingId) upsertBooking(r2.responseBody);

    renderRaceResult("bookRaceResult", "Request A", r1, "Request B", r2);
    showNotice("Fired 2 concurrent POST /api/bookings requests. Compare both outcomes below.", "info");
  });

  document.getElementById("btnLookupBooking").addEventListener("click", async () => {
    const id = document.getElementById("lookupBookingId").value.trim();
    if (!id) return;
    const res = await apiCall("GET", `/api/bookings/${encodeURIComponent(id)}`);
    if (res.ok && res.responseBody?.bookingId) {
      upsertBooking(res.responseBody);
      showNotice(`Refreshed ${shortId(id)} → ${res.responseBody.status}.`, "success");
    } else {
      showNotice(`Lookup failed (${res.status}): ${res.responseBody?.message || "not found"}`, "error");
    }
  });

  function renderRaceResult(containerId, labelA, resA, labelB, resB) {
    const el = document.getElementById(containerId);
    el.hidden = false;
    el.innerHTML = [
      { label: labelA, res: resA },
      { label: labelB, res: resB }
    ].map(({ label, res }) => `
      <div class="race-card">
        <div class="ledger-item-top">
          <strong class="mono">${esc(label)}</strong>
          <span class="${httpBadgeClass(res.status)}">${res.status} · ${res.ms}ms</span>
        </div>
        <pre>${esc(JSON.stringify(res.responseBody, null, 2))}</pre>
      </div>
    `).join("");
  }

  // =========================================================================
  // 04 · Payment Handlers + Replay & SEC-03 Race
  // =========================================================================
  function renderPayMethodFields() {
    const method = document.getElementById("payMethodSelect").value;
    const container = document.getElementById("payDetailsFields");
    if (method === "CARD") {
      container.innerHTML = `
        <div class="grid-2">
          <label class="field">
            <span class="field-label">cardToken</span>
            <input id="payCardToken" type="text" required value="tok_live_9f8a1234" />
          </label>
          <label class="field">
            <span class="field-label">Extra Unfiltered Field (verify SEC-04 redaction)</span>
            <input id="payExtraSecret" type="text" value="cvv-should-be-stripped" />
          </label>
        </div>
      `;
    } else if (method === "UPI") {
      container.innerHTML = `
        <label class="field">
          <span class="field-label">upiId (must contain @)</span>
          <input id="payUpiId" type="text" required value="aarav@okicici" />
        </label>
      `;
    } else {
      container.innerHTML = `
        <div class="grid-2">
          <label class="field">
            <span class="field-label">walletProvider</span>
            <input id="payWalletProvider" type="text" required value="PAYTM" />
          </label>
          <label class="field">
            <span class="field-label">walletAccountId</span>
            <input id="payWalletAccountId" type="text" required value="9876543210" />
          </label>
        </div>
      `;
    }
  }

  function buildPaymentDetails() {
    const method = document.getElementById("payMethodSelect").value;
    const simulateFailure = document.getElementById("paySimulateFailure").checked;
    const details = {};
    if (method === "CARD") {
      details.cardToken = document.getElementById("payCardToken").value.trim();
      const extra = document.getElementById("payExtraSecret")?.value.trim();
      if (extra) details.cvv = extra;
    } else if (method === "UPI") {
      details.upiId = document.getElementById("payUpiId").value.trim();
    } else {
      details.walletProvider = document.getElementById("payWalletProvider").value.trim();
      details.walletAccountId = document.getElementById("payWalletAccountId").value.trim();
    }
    if (simulateFailure) details.simulateFailure = true;
    return { method, details };
  }

  function syncPaySummary() {
    const id = document.getElementById("payBookingSelect").value;
    const booking = state.bookings.find((b) => b.bookingId === id);
    const el = document.getElementById("payBookingSummary");
    if (!booking) {
      el.innerHTML = `<span>Select or create a booking to pay.</span>`;
      return;
    }
    el.innerHTML = `
      <span>Booking <strong class="mono">${esc(shortId(booking.bookingId))}</strong> · ${esc(booking.checkIn)} → ${esc(booking.checkOut)} · <strong>${money(booking.totalAmount)}</strong></span>
      <span class="${statusBadgeClass(booking.status)}">${esc(booking.status)}</span>
    `;
  }

  document.getElementById("formPayment").addEventListener("submit", async (e) => {
    e.preventDefault();
    document.getElementById("payRaceResult").hidden = true;
    const bookingId = document.getElementById("payBookingSelect").value;
    const idempotencyKey = document.getElementById("payIdempotencyKey").value.trim();
    if (!bookingId) {
      showNotice("Create or select a booking first.", "error");
      return;
    }
    const { method, details } = buildPaymentDetails();
    const payload = { method, idempotencyKey, details };
    state.lastPayment = { bookingId, ...payload };
    saveState();

    const res = await apiCall("POST", `/api/bookings/${encodeURIComponent(bookingId)}/payments`, payload);
    if (res.ok && res.responseBody?.bookingStatus) {
      upsertBooking({ bookingId, status: res.responseBody.bookingStatus });
      showNotice(
        `Payment ${res.responseBody.paymentStatus} → booking ${res.responseBody.bookingStatus} (ref: ${res.responseBody.gatewayReference}).`,
        res.responseBody.paymentStatus === "SUCCESS" ? "success" : "error"
      );
    } else {
      showNotice(`Payment rejected (${res.status}): ${res.responseBody?.message || "check inspector"}`, "error");
    }
  });

  document.getElementById("btnReplayPayment").addEventListener("click", async () => {
    if (!state.lastPayment) {
      showNotice("Make one payment first so there is an idempotencyKey to replay.", "info");
      return;
    }
    const lp = state.lastPayment;
    const res = await apiCall("POST", `/api/bookings/${encodeURIComponent(lp.bookingId)}/payments`, {
      method: lp.method,
      idempotencyKey: lp.idempotencyKey,
      details: lp.details
    });
    if (res.ok) {
      showNotice(`Replayed key ${shortId(lp.idempotencyKey)} → returned gatewayReference ${res.responseBody?.gatewayReference}.`, "success");
    } else {
      showNotice(`Replay returned ${res.status}: ${res.responseBody?.message || ""}`, "error");
    }
  });

  document.getElementById("btnRacePayments").addEventListener("click", async () => {
    const bookingId = document.getElementById("payBookingSelect").value;
    if (!bookingId) {
      showNotice("Select a PENDING_PAYMENT booking first.", "error");
      return;
    }
    const { method, details } = buildPaymentDetails();
    const k1 = uuid();
    const k2 = uuid();
    const [r1, r2] = await Promise.all([
      apiCall("POST", `/api/bookings/${encodeURIComponent(bookingId)}/payments`, { method, idempotencyKey: k1, details }),
      apiCall("POST", `/api/bookings/${encodeURIComponent(bookingId)}/payments`, { method, idempotencyKey: k2, details })
    ]);

    for (const r of [r1, r2]) {
      if (r.ok && r.responseBody?.bookingStatus) {
        upsertBooking({ bookingId, status: r.responseBody.bookingStatus });
      }
    }
    renderRaceResult("payRaceResult", `Key k1 (${shortId(k1)})`, r1, `Key k2 (${shortId(k2)})`, r2);
    showNotice("Fired 2 concurrent payments with DIFFERENT keys. Expected: one 200 OK, one 409 Conflict (SEC-03).", "info");
  });

  // =========================================================================
  // 05 · Cancel Handler + Policy Preview
  // =========================================================================
  function syncCancelPreview() {
    const id = document.getElementById("cancelBookingSelect").value;
    const booking = state.bookings.find((b) => b.bookingId === id);
    const el = document.getElementById("cancelPolicyPreview");
    if (!booking) {
      el.innerHTML = `Select a booking to preview its expected <strong>TieredCancellationPolicy</strong> refund tier.`;
      return;
    }
    if (booking.status === "CANCELLED" || booking.status === "PAYMENT_FAILED") {
      el.innerHTML = `Booking is already <strong>${esc(booking.status)}</strong> — cancelling will return <strong>409 Conflict</strong>.`;
      return;
    }
    if (booking.status === "PENDING_PAYMENT") {
      el.innerHTML = `Expected policy: <strong>UNPAID_BOOKING_NO_REFUND (0%)</strong> · Held rooms will be released immediately.`;
      return;
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const ci = new Date(`${booking.checkIn}T00:00:00Z`);
    const days = Math.round((ci - today) / 86400000);
    if (days >= 7) {
      el.innerHTML = `Check-in is <strong>${days} days</strong> away → <strong>FREE_CANCELLATION_7_PLUS_DAYS (100% · ${money(booking.totalAmount)})</strong>.`;
    } else if (days >= 1) {
      const est = Number(booking.totalAmount || 0) * 0.8;
      el.innerHTML = `Check-in is <strong>${days} day(s)</strong> away → <strong>20_PERCENT_FEE_WITHIN_7_DAYS (80% · ~${money(est)})</strong>.`;
    } else {
      el.innerHTML = `Check-in is <strong>${days} day(s)</strong> away → <strong>NO_REFUND_WITHIN_24_HOURS (0%)</strong>.`;
    }
  }

  document.getElementById("formCancel").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bookingId = document.getElementById("cancelBookingSelect").value;
    if (!bookingId) {
      showNotice("Select a booking first.", "error");
      return;
    }
    const reason = document.getElementById("cancelReason").value.trim() || null;
    const res = await apiCall("POST", `/api/bookings/${encodeURIComponent(bookingId)}/cancel`, { reason });
    const card = document.getElementById("cancelResultCard");

    if (res.ok && res.responseBody?.bookingStatus) {
      upsertBooking({ bookingId, status: res.responseBody.bookingStatus });
      const b = res.responseBody;
      card.hidden = false;
      card.innerHTML = `
        <div class="card-head">
          <h3 class="card-title">Cancellation Recorded</h3>
          <span class="badge badge-danger">${esc(b.bookingStatus)}</span>
        </div>
        <div class="grid-3 mono" style="font-size:12.5px;">
          <div><div class="field-label">Refund Amount</div><strong>${money(b.refundAmount)} (${b.refundPercentage}%)</strong></div>
          <div><div class="field-label">Policy Applied</div><strong>${esc(b.policyApplied)}</strong></div>
          <div><div class="field-label">Inventory Released</div><strong>${b.inventoryReleased ? "YES" : "NO"}</strong></div>
        </div>
      `;
      showNotice(`Cancelled ${shortId(bookingId)} — refund ${money(b.refundAmount)} (${b.refundPercentage}%).`, "success");
    } else {
      card.hidden = true;
      showNotice(`Cancel failed (${res.status}): ${res.responseBody?.message || "check inspector"}`, "error");
    }
  });

  document.getElementById("btnVerifySearchAfterCancel").addEventListener("click", () => {
    switchTab("search");
    runSearch();
  });

  // =========================================================================
  // Wire Misc Controls & Initialize
  // =========================================================================
  document.getElementById("btnAddRoomTypeRow").addEventListener("click", () => addRoomTypeRow({ name: "Executive Suite", maxGuests: 4, totalInventory: 1, basePricePerNight: 8500 }));
  document.getElementById("btnAddGuestRow").addEventListener("click", () => addGuestRow({ name: "Diya Sharma", isPrimary: false }));
  document.getElementById("bookPropertySelect").addEventListener("change", syncBookRoomTypes);
  document.getElementById("bookRoomTypeSelect").addEventListener("change", updateBookCapacityMeta);
  document.getElementById("bookRooms").addEventListener("input", updateBookCapacityMeta);
  document.getElementById("payMethodSelect").addEventListener("change", renderPayMethodFields);
  document.getElementById("payBookingSelect").addEventListener("change", syncPaySummary);
  document.getElementById("cancelBookingSelect").addEventListener("change", syncCancelPreview);
  document.getElementById("btnNewIdempKey").addEventListener("click", () => {
    document.getElementById("payIdempotencyKey").value = uuid();
  });
  document.getElementById("btnClearLog").addEventListener("click", () => {
    httpLog = [];
    activeLogIndex = 0;
    renderInspector();
  });
  document.getElementById("btnCopyLastResponse").addEventListener("click", async () => {
    if (httpLog.length === 0) return;
    const json = JSON.stringify(httpLog[activeLogIndex]?.responseBody ?? {}, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      showNotice("Copied response JSON to clipboard.", "info");
    } catch (_) {
      showNotice("Could not access clipboard — copy from the code well.", "error");
    }
  });
  document.getElementById("btnClearSession").addEventListener("click", () => {
    state = defaultState();
    saveState();
    renderLedgerAndSelects();
    document.getElementById("searchResults").innerHTML = `<div class="empty-state">Run a search above to inspect available properties and per-night room inventory.</div>`;
    document.getElementById("cancelResultCard").hidden = true;
    document.getElementById("bookRaceResult").hidden = true;
    document.getElementById("payRaceResult").hidden = true;
    showNotice("Session ledger cleared. (Note: H2 database keeps rows until Spring Boot restarts.)", "info");
  });

  // Defaults on boot
  document.getElementById("searchFrom").value = offsetDate(10);
  document.getElementById("searchTo").value = offsetDate(12);
  document.getElementById("bookCheckIn").value = offsetDate(10);
  document.getElementById("bookCheckOut").value = offsetDate(12);
  document.getElementById("payIdempotencyKey").value = uuid();

  addRoomTypeRow({ name: "Deluxe King", maxGuests: 2, totalInventory: 3, basePricePerNight: 4500, amenities: "AC,WIFI" });
  addGuestRow({ name: "Aarav Mehta", email: "aarav@example.com", phone: "+91-9876543210", isPrimary: true });

  initThemeToggle();
  initTabs();
  renderPayMethodFields();
  renderLedgerAndSelects();
  renderInspector();
})();
