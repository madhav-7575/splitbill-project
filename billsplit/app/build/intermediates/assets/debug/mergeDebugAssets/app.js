const STORAGE_KEY = "split-bill-trips-v1";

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

function uid() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function money(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function defaultStore() {
  const tripId = uid();
  return {
    activeTripId: tripId,
    trips: [
      {
        id: tripId,
        name: "Goa Weekend",
        currency: "INR",
        participants: ["Asha", "Rohan", "Meera"],
        expenses: [
          {
            id: uid(),
            description: "Cab from station",
            amount: 900,
            paid_by: "Asha",
            split_between: ["Asha", "Rohan", "Meera"],
            created_at: Date.now() - 3000,
          },
          {
            id: uid(),
            description: "Dinner",
            amount: 1800,
            paid_by: "Rohan",
            split_between: ["Asha", "Rohan", "Meera"],
            created_at: Date.now() - 2000,
          },
        ],
        created_at: Date.now() - 4000,
      },
    ],
  };
}

function loadStore() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    const store = defaultStore();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return store;
  }
  return JSON.parse(saved);
}

function saveStore() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      activeTripId: state.activeTripId,
      trips: state.trips,
    })
  );
}

function calculateSummary(trip) {
  const balances = Object.fromEntries(trip.participants.map((name) => [name, 0]));

  trip.expenses.forEach((expense) => {
    const amount = money(expense.amount);
    const splitBetween = expense.split_between.length ? expense.split_between : trip.participants;
    balances[expense.paid_by] = (balances[expense.paid_by] || 0) + amount;

    const share = amount / splitBetween.length;
    splitBetween.forEach((name) => {
      balances[name] = (balances[name] || 0) - share;
    });
  });

  const debtors = Object.entries(balances)
    .filter(([, amount]) => amount < -0.004)
    .map(([name, amount]) => ({ name, amount: money(-amount) }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = Object.entries(balances)
    .filter(([, amount]) => amount > 0.004)
    .map(([name, amount]) => ({ name, amount: money(amount) }))
    .sort((a, b) => b.amount - a.amount);

  const settlements = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = money(Math.min(debtors[i].amount, creditors[j].amount));
    if (amount > 0) {
      settlements.push({ from: debtors[i].name, to: creditors[j].name, amount });
    }
    debtors[i].amount = money(debtors[i].amount - amount);
    creditors[j].amount = money(creditors[j].amount - amount);
    if (debtors[i].amount <= 0.004) i += 1;
    if (creditors[j].amount <= 0.004) j += 1;
  }

  return {
    total: money(trip.expenses.reduce((sum, expense) => sum + Number(expense.amount), 0)),
    balances: Object.entries(balances)
      .map(([name, balance]) => ({ name, balance: money(balance) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    settlements,
  };
}

function tripWithSummary(trip) {
  return { ...trip, summary: calculateSummary(trip) };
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
  state.trips.map(tripWithSummary).forEach((trip) => {
    const button = document.createElement("button");
    button.className = `trip-card ${trip.id === state.activeTripId ? "active" : ""}`;
    button.type = "button";
    button.innerHTML = `
      <strong>${trip.name}</strong>
      <span>${trip.participants.length} friends · ${trip.expenses.length} expenses</span>
    `;
    button.addEventListener("click", () => {
      state.activeTripId = trip.id;
      saveStore();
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
    row.querySelector("button").addEventListener("click", () => {
      const rawTrip = activeTrip();
      rawTrip.expenses = rawTrip.expenses.filter((item) => item.id !== expense.id);
      saveStore();
      render();
    });
    els.expenseList.append(row);
  });
}

function render() {
  const rawTrip = activeTrip();
  renderTrips();

  if (!rawTrip) {
    els.tripTitle.textContent = "Create a trip";
    return;
  }

  state.activeTripId = rawTrip.id;
  const trip = tripWithSummary(rawTrip);
  els.tripTitle.textContent = trip.name;
  els.totalSpent.textContent = formatMoney(trip.summary.total, trip.currency);
  renderPeople(trip);
  renderSettlements(trip);
  renderBalances(trip);
  renderExpenses(trip);
}

els.tripForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const participants = form
    .get("participants")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  if (participants.length < 2) return;

  const trip = {
    id: uid(),
    name: form.get("name").trim(),
    currency: form.get("currency"),
    participants: [...new Set(participants)],
    expenses: [],
    created_at: Date.now(),
  };
  state.trips.unshift(trip);
  state.activeTripId = trip.id;
  saveStore();
  formElement.reset();
  render();
});

els.expenseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const trip = activeTrip();
  if (!trip) return;

  const form = new FormData(formElement);
  const splitBetween = [...els.splitOptions.querySelectorAll("input:checked")].map((input) => input.value);
  if (!splitBetween.length) return;

  trip.expenses.unshift({
    id: uid(),
    description: form.get("description").trim(),
    amount: money(form.get("amount")),
    paid_by: form.get("paid_by"),
    split_between: splitBetween,
    created_at: Date.now(),
  });
  saveStore();
  formElement.reset();
  render();
});

els.participantForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const trip = activeTrip();
  const form = new FormData(formElement);
  const name = form.get("name").trim();
  if (!trip || !name) return;

  if (!trip.participants.includes(name)) {
    trip.participants.push(name);
  }
  saveStore();
  formElement.reset();
  render();
});

els.refreshBtn.addEventListener("click", render);

const store = loadStore();
state.trips = store.trips;
state.activeTripId = store.activeTripId || store.trips[0]?.id;
render();
