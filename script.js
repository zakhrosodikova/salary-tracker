'use strict';

// 1. Constants and Configuration
const STORAGE_KEY = 'finance_tracker_data';

const EXPENSE_CATEGORIES = [
  { id: 'housing', name: 'Аренда / Жильё', icon: '🏠' },
  { id: 'food', name: 'Продукты питания', icon: '🛒' },
  { id: 'utilities', name: 'Коммуналка', icon: '💡' },
  { id: 'subscriptions', name: 'Подписки', icon: '📺' },
  { id: 'transport', name: 'Транспорт', icon: '🚌' },
  { id: 'entertainment', name: 'Развлечения', icon: '🎮' },
  { id: 'health', name: 'Здоровье', icon: '💊' },
  { id: 'other_expense', name: 'Прочее', icon: '📦' },
];

const INCOME_CATEGORIES = [
  { id: 'salary', name: 'Зарплата', icon: '💼' },
  { id: 'freelance', name: 'Подработка / Фриланс', icon: '🛠️' },
  { id: 'bonus', name: 'Премия', icon: '🏆' },
  { id: 'gifts', name: 'Подарки', icon: '🎁' },
  { id: 'investments', name: 'Инвестиции / Дивиденды', icon: '📈' },
  { id: 'other_income', name: 'Прочее', icon: '📦' },
];

// 2. State Management
const state = {
  transactions: [],
  currentMonth: getCurrentMonth(),
  filterType: 'all',
};

// 3. Utility Functions
function generateId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random % 4) + 8;
    return value.toString(16);
  });
}

function formatCurrency(amount) {
  const fractionDigits = Number.isInteger(amount) ? 0 : 2;

  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

// Parses "YYYY-MM-DD" as a local date (new Date(string) would treat it as UTC)
function parseDate(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(dateString) {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).formatToParts(parseDate(dateString));
  const getPart = (type) => parts.find((part) => part.type === type).value;

  return `${getPart('day')} ${getPart('month').replace('.', '')} ${getPart('year')}`;
}

function formatMonth(month) {
  const date = parseDate(`${month}-01`);
  const name = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(date);

  return `${name[0].toUpperCase()}${name.slice(1)} ${date.getFullYear()}`;
}

// Local date, not toISOString(): that one is UTC and can return yesterday
function getToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${now.getFullYear()}-${month}-${day}`;
}

function getCurrentMonth() {
  return getToday().slice(0, 7);
}

function isValidDate(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    return false;
  }

  // Rejects dates like 2026-02-31, which Date silently rolls over
  return parseDate(dateString).getDate() === Number(dateString.slice(8));
}

function getCategories(type) {
  return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

function isValidTransaction(item) {
  return (
    typeof item?.id === 'string' &&
    (item.type === 'income' || item.type === 'expense') &&
    Number.isFinite(item.amount) &&
    item.amount > 0 &&
    typeof item.category === 'string' &&
    typeof item.date === 'string' &&
    isValidDate(item.date)
  );
}

function getVisibleTransactions() {
  return state.transactions.filter(
    (item) =>
      item.date.startsWith(state.currentMonth) &&
      (state.filterType === 'all' || item.type === state.filterType),
  );
}

// 4. LocalStorage Functions
function loadFromStorage() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');

    if (!Array.isArray(data)) {
      throw new Error('Stored data is not an array');
    }

    state.transactions = data.filter(isValidTransaction);
  } catch (error) {
    console.warn('Failed to load data:', error);
    state.transactions = [];
    alert('Сохранённые данные повреждены и не были загружены.');
  }
}

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.transactions));
  } catch (error) {
    if (error.name === 'QuotaExceededError') {
      alert('Не удалось сохранить данные. Очистите хранилище.');
    } else {
      console.error('Failed to save data:', error);
    }
  }
}

// 5. DOM Manipulation Functions
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

function updateDashboard() {
  // Sum in kopecks to avoid floating point errors (0.1 + 0.2)
  const totals = { income: 0, expense: 0 };
  getVisibleTransactions().forEach((item) => {
    totals[item.type] += Math.round(item.amount * 100);
  });

  const balance = (totals.income - totals.expense) / 100;
  const balanceElement = document.getElementById('balance-amount');

  balanceElement.textContent = formatCurrency(balance);
  balanceElement.classList.toggle('is-positive', balance > 0);
  balanceElement.classList.toggle('is-negative', balance < 0);
  document.getElementById('income-amount').textContent = formatCurrency(totals.income / 100);
  document.getElementById('expense-amount').textContent = formatCurrency(totals.expense / 100);
}

function createTransactionElement(transaction) {
  const { id, type, amount, category, date, note } = transaction;
  const icon = getCategories(type).find((item) => item.name === category)?.icon ?? '📦';
  const sign = type === 'income' ? '+' : '−';

  const element = createElement('article', `transaction transaction--${type}`);
  const iconElement = createElement('span', 'transaction__icon', icon);
  iconElement.setAttribute('aria-hidden', 'true');

  const details = createElement('div', 'transaction__details');
  const meta = [formatDate(date), note].filter(Boolean).join(' · ');
  details.append(
    createElement('p', 'transaction__category', category),
    createElement('p', 'transaction__meta', meta),
  );

  const amountElement = createElement('p', 'transaction__amount', `${sign}${formatCurrency(amount)}`);

  const deleteButton = createElement('button', 'transaction__delete', '×');
  deleteButton.type = 'button';
  deleteButton.setAttribute(
    'aria-label',
    `Удалить операцию: ${category}, ${formatCurrency(amount)}, ${formatDate(date)}`,
  );
  deleteButton.addEventListener('click', () => handleDeleteTransaction(id));

  element.append(iconElement, details, amountElement, deleteButton);
  return element;
}

function renderTransactions() {
  const list = document.getElementById('transactions-list');
  const transactions = getVisibleTransactions().sort(
    (a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)),
  );

  if (transactions.length === 0) {
    const message = state.transactions.length === 0 ? 'Нет операций' : 'Нет операций за выбранный период';
    list.replaceChildren(createElement('p', 'empty-state', message));
    return;
  }

  const fragment = document.createDocumentFragment();
  transactions.forEach((item) => fragment.append(createTransactionElement(item)));
  list.replaceChildren(fragment);
}

function populateCategories(type) {
  const options = getCategories(type).map(
    ({ name, icon }) => new Option(`${icon} ${name}`, name),
  );
  document.getElementById('category').replaceChildren(...options);
}

function populateMonthFilter() {
  const months = new Set(state.transactions.map((item) => item.date.slice(0, 7)));
  months.add(getCurrentMonth());

  // The selected month disappears after its last transaction is deleted
  if (!months.has(state.currentMonth)) {
    state.currentMonth = getCurrentMonth();
  }

  const options = [...months]
    .sort()
    .reverse()
    .map((month) => new Option(formatMonth(month), month));
  const select = document.getElementById('month-filter');
  select.replaceChildren(...options);
  select.value = state.currentMonth;
}

function render() {
  updateDashboard();
  renderTransactions();
}

// 6. Event Handlers
function handleFormSubmit(event) {
  event.preventDefault();

  const form = event.target;
  const data = new FormData(form);
  const type = data.get('type');
  const amount = Math.round(Number(data.get('amount')) * 100) / 100;
  const category = data.get('category');
  const date = data.get('date');

  const isValid =
    Number.isFinite(amount) &&
    amount > 0 &&
    getCategories(type).some((item) => item.name === category) &&
    isValidDate(date);

  if (!isValid) {
    alert('Проверьте сумму, категорию и дату.');
    return;
  }

  state.transactions.push({
    id: generateId(),
    type,
    amount,
    category,
    date,
    note: data.get('note').trim(),
    createdAt: new Date().toISOString(),
  });
  saveToStorage();

  form.reset();
  form.elements.date.value = getToday();
  populateCategories('expense');
  populateMonthFilter();
  render();
}

function handleDeleteTransaction(id) {
  if (!confirm('Удалить операцию?')) {
    return;
  }

  state.transactions = state.transactions.filter((item) => item.id !== id);
  saveToStorage();
  populateMonthFilter();
  render();
}

function handleTypeChange(type) {
  populateCategories(type);
}

function handleMonthFilterChange(month) {
  state.currentMonth = month;
  render();
}

function handleTypeFilterChange(type) {
  state.filterType = type;
  render();
}

// 7. Initialization
function init() {
  loadFromStorage();
  document.getElementById('date').value = getToday();
  populateCategories('expense');
  populateMonthFilter();
  render();

  document.getElementById('transaction-form').addEventListener('submit', handleFormSubmit);
  document
    .getElementById('month-filter')
    .addEventListener('change', (e) => handleMonthFilterChange(e.target.value));
  document
    .getElementById('type-filter')
    .addEventListener('change', (e) => handleTypeFilterChange(e.target.value));
  document.querySelectorAll('input[name="type"]').forEach((radio) => {
    radio.addEventListener('change', (e) => handleTypeChange(e.target.value));
  });

  // The browser may restore the previous filter value on reload
  document.getElementById('type-filter').value = state.filterType;
}

document.addEventListener('DOMContentLoaded', init);
