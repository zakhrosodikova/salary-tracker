'use strict';

const RECENT_LIMIT = 5;

function getCurrentMonthTransactions() {
  const month = getCurrentMonth();
  return state.transactions.filter((item) => item.date.startsWith(month));
}

function populateCategories(type) {
  const options = getCategories(type).map(({ name, icon }) => new Option(`${icon} ${name}`, name));
  document.getElementById('category').replaceChildren(...options);
}

function render() {
  renderTotals(getCurrentMonthTransactions());
  renderTransactionList(
    document.getElementById('transactions-list'),
    sortByDateDesc(state.transactions).slice(0, RECENT_LIMIT),
    'Нет операций',
    render,
  );
}

async function handleFormSubmit(event) {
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

  try {
    await createTransaction({ type, amount, category, date, note: data.get('note').trim() });
  } catch (error) {
    alert(`Не удалось сохранить операцию: ${error.message}`);
    return;
  }

  form.reset();
  form.elements.date.value = getToday();
  populateCategories('expense');
  render();
}

async function init() {
  if (!(await loadTransactions())) {
    return;
  }

  document.getElementById('date').value = getToday();
  populateCategories('expense');
  render();

  // The "+" button in the tab bar leads here as index.html#add
  if (location.hash === '#add') {
    document.getElementById('amount').focus();
  }

  document.getElementById('transaction-form').addEventListener('submit', handleFormSubmit);
  document.querySelectorAll('input[name="type"]').forEach((radio) => {
    radio.addEventListener('change', (e) => populateCategories(e.target.value));
  });
}

document.addEventListener('DOMContentLoaded', init);
