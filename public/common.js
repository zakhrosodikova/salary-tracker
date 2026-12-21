'use strict';

// 1. Constants and Configuration
// Before the backend existed, data lived in localStorage; it is imported once
const LEGACY_STORAGE_KEY = 'finance_tracker_data';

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
  user: null,
};

// 3. Utility Functions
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

// 4. API Functions
async function api(path, options = {}) {
  const hasBody = options.body !== undefined;
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) {
    return null;
  }

  // Session expired or not logged in: go to the login page
  if (response.status === 401) {
    location.replace('login.html');
    const error = new Error('Требуется вход.');
    error.isAuthRedirect = true;
    throw error;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error ?? `Ошибка сервера (${response.status})`);
  }

  return data;
}

async function migrateLegacyData() {
  let raw = null;

  try {
    raw = localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch (error) {
    return;
  }

  if (!raw) {
    return;
  }

  try {
    const data = JSON.parse(raw);
    const valid = Array.isArray(data) ? data.filter(isValidTransaction) : [];

    if (valid.length > 0) {
      await api('/api/transactions/import', { method: 'POST', body: { transactions: valid } });
    }

    // Removed only after a successful import, so nothing is lost on failure
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch (error) {
    console.warn('Failed to import legacy data:', error);
  }
}

function showError(message) {
  const container = document.querySelector('.app-container');
  let banner = document.getElementById('error-banner');

  if (!banner) {
    banner = createElement('p', 'error-banner');
    banner.id = 'error-banner';
    banner.setAttribute('role', 'alert');
    container.prepend(banner);
  }

  banner.textContent = message;
}

async function handleLogout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch (error) {
    console.warn('Logout request failed:', error);
  }

  location.replace('login.html');
}

// Shows who is logged in and wires the logout button; redirects to login.html without a session
async function loadSession() {
  const { user } = await api('/api/auth/me');
  state.user = user;

  const emailElement = document.getElementById('user-email');
  emailElement.textContent = user.email;
  emailElement.title = user.email;
  document.getElementById('logout-button').addEventListener('click', handleLogout);
}

// Returns true when the user is logged in and transactions were loaded;
// on failure redirects to the login page or shows an error banner
async function loadTransactions() {
  try {
    await loadSession();
    await migrateLegacyData();
    state.transactions = await api('/api/transactions');
    return true;
  } catch (error) {
    if (error.isAuthRedirect) {
      return false;
    }

    console.error('Failed to load transactions:', error);
    showError('Не удалось загрузить данные. Убедитесь, что сервер запущен (npm start).');
    return false;
  }
}

async function createTransaction(data) {
  const created = await api('/api/transactions', { method: 'POST', body: data });
  state.transactions.push(created);
  return created;
}

async function deleteTransaction(id) {
  await api(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  state.transactions = state.transactions.filter((item) => item.id !== id);
}

// 5. Shared DOM and calculation helpers
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

// Sum in kopecks to avoid floating point errors (0.1 + 0.2)
function calcTotals(transactions) {
  const totals = { income: 0, expense: 0 };
  transactions.forEach((item) => {
    totals[item.type] += Math.round(item.amount * 100);
  });

  return {
    income: totals.income / 100,
    expense: totals.expense / 100,
    balance: (totals.income - totals.expense) / 100,
  };
}

function renderTotals(transactions) {
  const totals = calcTotals(transactions);
  const balanceElement = document.getElementById('balance-amount');

  balanceElement.textContent = formatCurrency(totals.balance);
  balanceElement.classList.toggle('is-positive', totals.balance > 0);
  balanceElement.classList.toggle('is-negative', totals.balance < 0);
  document.getElementById('income-amount').textContent = formatCurrency(totals.income);
  document.getElementById('expense-amount').textContent = formatCurrency(totals.expense);
}

function sortByDateDesc(transactions) {
  return [...transactions].sort(
    (a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)),
  );
}

function createTransactionElement(transaction, onDelete) {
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
  deleteButton.addEventListener('click', async () => {
    if (!confirm('Удалить операцию?')) {
      return;
    }

    try {
      await deleteTransaction(id);
      onDelete();
    } catch (error) {
      alert(`Не удалось удалить операцию: ${error.message}`);
    }
  });

  element.append(iconElement, details, amountElement, deleteButton);
  return element;
}

function renderTransactionList(listElement, transactions, emptyMessage, onDelete) {
  if (transactions.length === 0) {
    listElement.replaceChildren(createElement('p', 'empty-state', emptyMessage));
    return;
  }

  const fragment = document.createDocumentFragment();
  transactions.forEach((item) => fragment.append(createTransactionElement(item, onDelete)));
  listElement.replaceChildren(fragment);
}

// Months with data (newest first) plus the current one
function getMonths() {
  const months = new Set(state.transactions.map((item) => item.date.slice(0, 7)));
  months.add(getCurrentMonth());
  return [...months].sort().reverse();
}

// Fills a month <select>; keeps `selected` if it still exists, else falls back
function populateMonthSelect(select, selected, withAll = false) {
  const months = getMonths();
  const options = months.map((month) => new Option(formatMonth(month), month));

  if (withAll) {
    options.unshift(new Option('Всё время', 'all'));
  }

  select.replaceChildren(...options);
  const isKnown = selected === 'all' ? withAll : months.includes(selected);
  select.value = isKnown ? selected : getCurrentMonth();
  return select.value;
}
