const state = {
  trips: [],
  activeTripId: null,
};

const els = {
  tripList: document.querySelector("#tripList"),
  tripTitle: document.querySelector("#tripTitle"),
  totalSpent: document.querySelector("#totalSpent"),
  participantCount: document.querySelector("#participantCount"),
  paidBySelect: document.querySelector("#paidBySelect"),
  splitOptions: document.querySelector("#splitOptions"),
  settlementList: document.querySelector("#settlementList"),
  settlementCount: document.querySelector("#settlementCount"),
  balanceList: document.querySelector("#balanceList"),
  expenseList: document.querySelector("#expenseList"),
  expenseCount: document.querySelector("#expenseCount"),
  tripForm: document.querySelector("#tripForm"),
  expenseForm: document.querySelector("#expenseForm"),
  participantForm: document.querySelector("#participantForm"),
  refreshBtn: document.querySelector("#refreshBtn"),
  emptyTemplate: document.querySelector("#emptyTemplate"),
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }
  return data;
}

function activeTrip() {
  return state.trips.find((trip) => trip.id === state.activeTripId) || state.trips[0];
}

function formatMoney(amount, currency) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function emptyNode(title = "Nothing here yet", body = "Add an expense to see this fill in.") {
  const node = els.emptyTemplate.content.cloneNode(true);
  node.querySelector("strong").textContent = title;
  node.querySelector("p").textContent = body;
  return node;
}

function renderTrips() {
  els.tripList.replaceChildren();
  state.trips.forEach((trip) => {
    const button = document.createElement("button");
    button.className = `trip-card ${trip.id === state.activeTripId ? "active" : ""}`;
    button.type = "button";
    button.innerHTML = `
      <strong>${trip.name}</strong>
      <span>${trip.participants.length} friends · ${trip.expenses.length} expenses</span>
    `;
    button.addEventListener("click", () => {
      state.activeTripId = trip.id;
      render();
    });
    els.tripList.append(button);
  });
}

function renderPeople(trip) {
  els.participantCount.textContent = `${trip.participants.length} friends`;
  els.paidBySelect.replaceChildren();
  els.splitOptions.replaceChildren();

  trip.participants.forEach((name) => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    els.paidBySelect.append(option);

    const label = document.createElement("label");
    label.className = "split-chip";
    label.innerHTML = `<input type="checkbox" value="${name}" checked> ${name}`;
    els.splitOptions.append(label);
  });
}

function renderSettlements(trip) {
  const settlements = trip.summary.settlements;
  els.settlementCount.textContent = `${settlements.length} payments`;
  els.settlementList.replaceChildren();

  if (!settlements.length) {
    els.settlementList.append(emptyNode("All settled", "No one owes anyone for this trip."));
    return;
  }

  settlements.forEach((settlement) => {
    const row = document.createElement("div");
    row.className = "settlement";
    row.innerHTML = `
      <div class="route">
        <strong>${settlement.from}</strong>
        <span>pays</span>
        <strong>${settlement.to}</strong>
      </div>
      <div class="amount">${formatMoney(settlement.amount, trip.currency)}</div>
    `;
    els.settlementList.append(row);
  });
}

function renderBalances(trip) {
  els.balanceList.replaceChildren();
  trip.summary.balances.forEach((person) => {
    const status = person.balance > 0 ? "positive" : person.balance < 0 ? "negative" : "neutral";
    const phrase = person.balance > 0 ? "gets back" : person.balance < 0 ? "owes" : "is settled";
    const row = document.createElement("div");
    row.className = "balance-row";
    row.innerHTML = `
      <div>
        <strong>${person.name}</strong>
        <p class="${status}">${phrase}</p>
      </div>
      <div class="amount ${status}">${formatMoney(Math.abs(person.balance), trip.currency)}</div>
    `;
    els.balanceList.append(row);
  });
}

function renderExpenses(trip) {
  els.expenseCount.textContent = `${trip.expenses.length} items`;
  els.expenseList.replaceChildren();

  if (!trip.expenses.length) {
    els.expenseList.append(emptyNode("No expenses saved", "Add payments as they happen and they will stay here."));
    return;
  }

  trip.expenses.forEach((expense) => {
    const row = document.createElement("div");
    row.className = "expense-row";
    row.innerHTML = `
      <div>
        <strong>${expense.description}</strong>
        <p>${expense.paid_by} paid · split with ${expense.split_between.join(", ")}</p>
      </div>
      <div class="amount">${formatMoney(expense.amount, trip.currency)}</div>
      <button class="delete-button" type="button" title="Delete expense" aria-label="Delete expense">×</button>
    `;
    row.querySelector("button").addEventListener("click", async () => {
      const updated = await api(`/api/trips/${trip.id}/expenses/${expense.id}`, { method: "DELETE" });
      updateTrip(updated);
    });
    els.expenseList.append(row);
  });
}

function render() {
  const trip = activeTrip();
  renderTrips();

  if (!trip) {
    els.tripTitle.textContent = "Create a trip";
    return;
  }

  state.activeTripId = trip.id;
  els.tripTitle.textContent = trip.name;
  els.totalSpent.textContent = formatMoney(trip.summary.total, trip.currency);
  renderPeople(trip);
  renderSettlements(trip);
  renderBalances(trip);
  renderExpenses(trip);
}

function updateTrip(updatedTrip) {
  state.trips = state.trips.map((trip) => (trip.id === updatedTrip.id ? updatedTrip : trip));
  state.activeTripId = updatedTrip.id;
  render();
}

async function loadTrips() {
  const data = await api("/api/trips");
  state.trips = data.trips;
  state.activeTripId = data.active_trip_id || data.trips[0]?.id;
  render();
}

els.tripForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const participants = form
    .get("participants")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const trip = await api("/api/trips", {
    method: "POST",
    body: JSON.stringify({
      name: form.get("name"),
      currency: form.get("currency"),
      participants,
    }),
  });
  state.trips.unshift(trip);
  state.activeTripId = trip.id;
  formElement.reset();
  render();
});

els.expenseForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const trip = activeTrip();
  if (!trip) return;

  const form = new FormData(formElement);
  const splitBetween = [...els.splitOptions.querySelectorAll("input:checked")].map((input) => input.value);
  const updated = await api(`/api/trips/${trip.id}/expenses`, {
    method: "POST",
    body: JSON.stringify({
      description: form.get("description"),
      amount: form.get("amount"),
      paid_by: form.get("paid_by"),
      split_between: splitBetween,
    }),
  });
  formElement.reset();
  updateTrip(updated);
});

els.participantForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const trip = activeTrip();
  if (!trip) return;

  const form = new FormData(formElement);
  const updated = await api(`/api/trips/${trip.id}/participants`, {
    method: "POST",
    body: JSON.stringify({ name: form.get("name") }),
  });
  updateTrip(updated);
  formElement.reset();
});

els.refreshBtn.addEventListener("click", loadTrips);

loadTrips().catch((error) => {
  els.tripTitle.textContent = "Could not load trips";
  console.error(error);
});
