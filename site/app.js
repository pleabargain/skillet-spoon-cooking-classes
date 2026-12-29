// Skillet & Spoon frontend. All class data and admin calculations come from blood.wasm.

const state = {
  ex: null,
  catalog: [],
  overview: [],
  filter: "All",
};

// Class photos live in site/img/ beside the page.
const ASSET_BASE = "img/";
const IMAGES = {
  2: ASSET_BASE + "sushi.jpg",
  4: ASSET_BASE + "thai.jpg",
  5: ASSET_BASE + "pastry.jpg",
  6: ASSET_BASE + "vegan.jpg",
  7: ASSET_BASE + "pizza.jpg",
};

const FALLBACKS = {
  1: { cls: "f-pasta", emoji: "🍝" },
  3: { cls: "f-bread", emoji: "🥖" },
  8: { cls: "f-chocolate", emoji: "🍫" },
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat("en-US");

function money(cents, exact = false) {
  const v = cents / 100;
  return (exact ? usd2 : usd).format(v);
}

function signedMoney(cents) {
  const v = cents / 100;
  const text = usd.format(Math.abs(v));
  return (cents < 0 ? "−" : "") + text;
}

function signedMoneyExact(cents) {
  const text = usd2.format(Math.abs(cents / 100));
  return (cents < 0 ? "−" : "") + text;
}

function pct(bp) {
  return (bp / 100).toFixed(1) + "%";
}

function mult(bp) {
  return (bp / 10000).toFixed(2).replace(/0$/, "") + "×";
}

// Minutes as hours, e.g. 615 -> "10.3 h".
function hours(min) {
  return (min / 60).toFixed(1).replace(/\.0$/, "") + " h";
}

function minutesText(min) {
  return `${min} min (${hours(min)})`;
}

async function loadEngine() {
  const response = await fetch("blood.wasm");
  if (!response.ok) throw new Error("blood.wasm did not load: " + response.status);
  const bytes = await response.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  state.ex = instance.exports;
}

// Call a Blood export. Scalars are passed as numbers; u64 arguments must be BigInt.
function callEngine(name, ...args) {
  const ex = state.ex;
  const size = 262144;
  const ptr = ex.blood_alloc(size, 16) >>> 0;
  if (ptr === 0) throw new Error("blood_alloc failed");
  try {
    const len = ex[name](...args, ptr, size) >>> 0;
    const text = new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ptr, len));
    return JSON.parse(text);
  } finally {
    ex.blood_free(ptr, size);
  }
}

function el(id) {
  return document.getElementById(id);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ------------------------------ Storefront ------------------------------

function renderFilters() {
  const cats = ["All", ...new Set(state.catalog.map((c) => c.category))];
  el("filters").innerHTML = cats
    .map((c) => `<button class="chip${c === state.filter ? " active" : ""}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
    .join("");
  for (const chip of el("filters").querySelectorAll(".chip")) {
    chip.addEventListener("click", () => {
      state.filter = chip.dataset.cat;
      renderFilters();
      renderCatalog();
    });
  }
}

function renderCatalog() {
  const items = state.catalog.filter((c) => state.filter === "All" || c.category === state.filter);
  el("catalog").innerHTML = items
    .map((c) => {
      const img = IMAGES[c.id];
      const fb = FALLBACKS[c.id] || { cls: "f-pasta", emoji: "🍳" };
      const media = img
        ? `<img src="${img}" alt="${escapeHtml(c.title)}" loading="lazy">`
        : `<div class="card-media fallback ${fb.cls}" aria-hidden="true">${fb.emoji}</div>`;
      const menu = c.menu.map((m) => `<li>${escapeHtml(m)}</li>`).join("");
      return `
        <article class="card">
          <div class="card-media">${media}
            <span class="badge">${escapeHtml(c.category)}</span>
            <span class="price-tag">${money(c.ticket_cents)} / seat</span>
          </div>
          <div class="card-body">
            <div class="card-title-row">
              <h3>${escapeHtml(c.title)}</h3>
              <span class="level">${escapeHtml(c.level)}</span>
            </div>
            <p class="card-desc">${escapeHtml(c.description)}</p>
            <ul class="menu">${menu}</ul>
            <div class="meta">
              <span>Chef <strong>${escapeHtml(c.chef)}</strong></span>
              <span>Venue <strong>${escapeHtml(c.venue)}</strong></span>
              <span>Next session <strong>${escapeHtml(c.next_session)}</strong> · ${c.duration_min} min</span>
              <span>${c.max_seats} seats · <strong>${c.seats_left} left</strong></span>
            </div>
            <button class="card-btn" data-plan="${c.id}">Plan this class in admin →</button>
          </div>
        </article>`;
    })
    .join("");
  for (const btn of el("catalog").querySelectorAll("[data-plan]")) {
    btn.addEventListener("click", () => {
      selectClass(Number(btn.dataset.plan));
      showTab("admin");
    });
  }
}

// ------------------------------ Admin window ------------------------------

function renderOverview() {
  const rows = state.overview
    .map((o) => {
      const profitClass = o.profit_cents >= 0 ? "pos" : "neg";
      const be = o.break_even_participants === 0
        ? `<span class="pill no">never</span>`
        : `${o.break_even_participants} / ${o.max_seats}<span class="pill ${o.break_even_reached ? "ok" : "no"}">${o.break_even_reached ? "reachable" : "above capacity"}</span>`;
      return `
        <tr data-id="${o.class_id}">
          <td><strong>${escapeHtml(o.title)}</strong></td>
          <td>${escapeHtml(o.venue)}</td>
          <td class="num">${o.max_seats}</td>
          <td class="num">${money(o.ticket_cents)}</td>
          <td class="num">${money(o.ingredient_cost_cents, true)}</td>
          <td class="num">${money(o.estimated_ingredient_cost_cents, true)}</td>
          <td class="num">${money(o.marketing_cost_cents)}</td>
          <td class="num ${profitClass}">${signedMoney(o.profit_cents)}</td>
          <td class="num ${o.profit_per_hour_cents >= 0 ? "pos" : "neg"}">${signedMoneyExact(o.profit_per_hour_cents)}/h</td>
          <td class="num">${be}</td>
          <td class="num">${o.days_to_fill}</td>
          <td class="num">${int.format(o.pieces_total)}</td>
        </tr>`;
    })
    .join("");
  el("overview-body").innerHTML = rows;
  for (const tr of el("overview-body").querySelectorAll("tr")) {
    tr.addEventListener("click", () => selectClass(Number(tr.dataset.id)));
  }
}

function highlightOverview() {
  const id = Number(el("sel-class").value);
  for (const tr of el("overview-body").querySelectorAll("tr")) {
    tr.classList.toggle("selected", Number(tr.dataset.id) === id);
  }
}

function fillClassSelect() {
  el("sel-class").innerHTML = state.catalog
    .map((c) => `<option value="${c.id}">${escapeHtml(c.title)} — ${escapeHtml(c.venue)}</option>`)
    .join("");
}

function selectClass(id) {
  el("sel-class").value = String(id);
  const cls = state.catalog.find((c) => c.id === id);
  if (!cls) return;
  const slider = el("inp-participants");
  slider.max = String(cls.max_seats);
  slider.value = String(cls.max_seats);
  el("inp-ticket").value = String(Math.round(cls.ticket_cents / 100));
  highlightOverview();
  updateEstimate();
}

function tile(label, value, sub, extraClass = "") {
  return `<div class="tile ${extraClass}"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
}

function renderEstimate(e) {
  const profitClass = e.profit_cents >= 0 ? "pos" : "neg";
  const estClass = e.estimated_profit_cents >= 0 ? "pos" : "neg";
  const beSub = e.break_even_participants === 0
    ? "Ticket does not cover per-seat costs"
    : e.break_even_reached
      ? `Reachable: ${e.break_even_participants} of ${e.max_seats} seats · break-even revenue ${money(e.break_even_revenue_cents)}`
      : `Needs ${e.break_even_participants} seats, but the room holds ${e.max_seats}`;
  const beBadge = e.break_even_participants === 0
    ? `<span class="pill no">never</span>`
    : `<span class="pill ${e.break_even_reached ? "ok" : "no"}">${e.break_even_reached ? "reachable" : "not reachable"}</span>`;

  el("tiles").innerHTML = [
    tile("Profit at this turnout", `<span class="${profitClass}">${signedMoney(e.profit_cents)}</span>`, `Revenue ${money(e.revenue_cents)} · margin ${pct(e.margin_bp)}`),
    tile("Profit with estimated ingredients", `<span class="${estClass}">${signedMoney(e.estimated_profit_cents)}</span>`, `Risk reserve ${money(e.ingredient_risk_cents, true)} for waste and price movement`),
    tile("Profit per owner hour", `<span class="${e.profit_per_hour_cents >= 0 ? "pos" : "neg"}">${signedMoneyExact(e.profit_per_hour_cents)}/h</span>`, `${hours(e.total_minutes)} of work: prep, teach, market and clean-up`),
    tile("Break-even participants", `${e.break_even_participants === 0 ? "—" : e.break_even_participants} ${beBadge}`, beSub),
    tile("Time to fill the room", `${e.days_to_fill} days`, `${(e.days_to_fill / 7).toFixed(1)} weeks · ${int.format(e.daily_clicks)} clicks per day · ${e.participants} seats`),
    tile("Promotion material", `${int.format(e.pieces_total)} pieces`, `${e.creative_assets} creative assets · market density ${mult(e.market_density_bp)}`),
  ].join("");

  const beLabel = e.break_even_participants === 0
    ? "Not possible at this ticket price"
    : `${e.break_even_participants} seats (${e.break_even_reached ? "inside capacity" : "above capacity"})`;

  el("cost-table").innerHTML = `
    <dl class="kv">
      <dt>Ingredient cost per participant</dt><dd>${money(e.ingredient_per_head_cents, true)}</dd>
      <dt>Ingredient cost (${e.participants} participants + pantry)</dt><dd>${money(e.ingredient_cost_cents, true)}</dd>
      <dt>Estimated ingredient cost (waste + price movement)</dt><dd>${money(e.estimated_ingredient_cost_cents, true)}</dd>
      <dt>Venue (fixed hire + per head)</dt><dd>${money(e.venue_cost_cents, true)}</dd>
      <dt>Chef fee</dt><dd>${money(e.chef_cents, true)}</dd>
      <dt>Supplies</dt><dd>${money(e.supplies_cents, true)}</dd>
      <dt>Marketing (ads ${money(e.ad_spend_cents)} + creative ${money(e.campaign_base_cents)})</dt><dd>${money(e.marketing_cost_cents, true)}</dd>
      <dt class="total">Total cost</dt><dd class="total">${money(e.total_cost_cents, true)}</dd>
      <dt>Revenue</dt><dd>${money(e.revenue_cents, true)}</dd>
      <dt>Profit per participant</dt><dd class="${profitClass}">${signedMoney(e.profit_per_participant_cents)}</dd>
      <dt>Contribution per participant</dt><dd>${money(e.contribution_per_participant_cents, true)}</dd>
      <dt>Operating break-even (before marketing)</dt><dd>${e.operating_break_even_participants === 0 ? "never" : e.operating_break_even_participants + " seats"}</dd>
      <dt>Break-even with marketing</dt><dd>${beLabel}</dd>
      <dt class="total">Prep time (buy and prepare)</dt><dd class="total">${minutesText(e.prep_minutes)}</dd>
      <dt>Teaching time</dt><dd>${minutesText(e.teach_minutes)}</dd>
      <dt>Marketing time (${e.days_to_fill} campaign days)</dt><dd>${minutesText(e.market_minutes)}</dd>
      <dt>Clean-up time</dt><dd>${minutesText(e.clean_minutes)}</dd>
      <dt>Total owner time</dt><dd>${minutesText(e.total_minutes)}</dd>
      <dt>Profit per owner hour (all hours)</dt><dd class="${e.profit_per_hour_cents >= 0 ? "pos" : "neg"}">${signedMoneyExact(e.profit_per_hour_cents)}/h</dd>
      <dt>Estimated profit per owner hour</dt><dd class="${e.estimated_profit_per_hour_cents >= 0 ? "pos" : "neg"}">${signedMoneyExact(e.estimated_profit_per_hour_cents)}/h</dd>
      <dt>Revenue per owner hour</dt><dd>${money(e.revenue_per_hour_cents, true)}/h</dd>
    </dl>`;

  el("ingredient-body").innerHTML = e.ingredient_lines
    .map((g) => `<tr><td>${escapeHtml(g.name)}</td><td class="num">${g.qty} ${escapeHtml(g.unit)}</td><td class="num">${money(g.line_cost_cents, true)}</td></tr>`)
    .join("");

  const pieceRows = [
    ["Flyers", e.pieces_flyers],
    ["Posters", e.pieces_posters],
    ["Social posts", e.pieces_social],
    ["Partner drops", e.pieces_partner],
  ];
  const maxPieces = Math.max(1, ...pieceRows.map((r) => r[1]));
  el("marketing").innerHTML = `
    <div class="split">
      <div class="mini"><div class="label">Leads needed</div><div class="big-num">${e.leads_needed}</div></div>
      <div class="mini"><div class="label">Ad clicks needed</div><div class="big-num">${int.format(e.clicks_needed)}</div></div>
    </div>
    <dl class="kv">
      <dt>Target participants</dt><dd>${e.participants}</dd>
      <dt>Ad spend (${int.format(e.clicks_needed)} clicks × CPC)</dt><dd>${money(e.ad_spend_cents)}</dd>
      <dt>Creative production</dt><dd>${money(e.campaign_base_cents)}</dd>
      <dt class="total">Estimated marketing cost</dt><dd class="total">${money(e.marketing_cost_cents)}</dd>
      <dt>Daily clicks at current reach</dt><dd>${int.format(e.daily_clicks)}</dd>
      <dt>Marketing work to fill the room</dt><dd>${minutesText(e.market_minutes)}</dd>
      <dt class="total">Time to get enough clients</dt><dd class="total">${e.days_to_fill} days (${(e.days_to_fill / 7).toFixed(1)} weeks)</dd>
    </dl>
    <h4 class="sub">Promotion material for a dense market</h4>
    <p class="hint">${int.format(e.pieces_total)} pieces at ${mult(e.market_density_bp)} market density and ${e.touches} touches per client. More competition needs more touches.</p>
    <div class="piece-list">
      ${pieceRows.map(([label, n]) => `
        <div class="piece-row">
          <span>${label}</span>
          <span class="bar"><i style="width:${Math.round((n / maxPieces) * 100)}%"></i></span>
          <span>${int.format(n)}</span>
        </div>`).join("")}
    </div>
    <dl class="kv">
      <dt>Creative assets to design</dt><dd>${e.creative_assets}</dd>
      <dt>Promotion pieces total</dt><dd>${int.format(e.pieces_total)}</dd>
    </dl>`;
}

function updateEstimate() {
  if (!state.ex) return;
  const cls = state.catalog.find((c) => c.id === Number(el("sel-class").value));
  if (!cls) return;
  const participants = Number(el("inp-participants").value);
  const ticketCents = Math.max(0, Math.round(Number(el("inp-ticket").value || 0) * 100));
  const densityBp = Number(el("sel-density").value);
  el("lbl-participants").textContent = `${participants} / ${cls.max_seats}`;
  const e = callEngine(
    "estimate_json",
    cls.id,
    participants,
    BigInt(ticketCents),
    densityBp,
  );
  if (!e || e.title === undefined) return;
  renderEstimate(e);
  highlightOverview();
}

// ------------------------------ Tabs ------------------------------

function showTab(name) {
  const admin = name === "admin";
  el("view-classes").hidden = admin;
  el("view-admin").hidden = !admin;
  el("tab-classes").classList.toggle("active", !admin);
  el("tab-admin").classList.toggle("active", admin);
  el("tab-classes").setAttribute("aria-selected", String(!admin));
  el("tab-admin").setAttribute("aria-selected", String(admin));
  if (admin) highlightOverview();
}

function wireAdmin() {
  el("tab-classes").addEventListener("click", () => showTab("classes"));
  el("tab-admin").addEventListener("click", () => showTab("admin"));
  el("sel-class").addEventListener("change", () => {
    const cls = state.catalog.find((c) => c.id === Number(el("sel-class").value));
    if (cls) {
      const slider = el("inp-participants");
      const wasFull = slider.value === slider.max;
      slider.max = String(cls.max_seats);
      if (wasFull || Number(slider.value) > cls.max_seats) slider.value = String(cls.max_seats);
      el("inp-ticket").value = String(Math.round(cls.ticket_cents / 100));
    }
    updateEstimate();
  });
  el("inp-participants").addEventListener("input", updateEstimate);
  el("inp-ticket").addEventListener("input", updateEstimate);
  el("sel-density").addEventListener("change", updateEstimate);
}

async function start() {
  try {
    await loadEngine();
    state.catalog = callEngine("catalog_json");
    state.overview = callEngine("admin_overview_json");
    fillClassSelect();
    renderFilters();
    renderCatalog();
    renderOverview();
    wireAdmin();
    selectClass(1);
  } catch (err) {
    el("catalog").innerHTML = `<p class="loading">The Blood engine could not start: ${escapeHtml(err.message)}</p>`;
    console.error(err);
  }
}

start();
