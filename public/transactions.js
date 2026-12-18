'use strict';

const filters = {
  month: getCurrentMonth(),
  type: 'all',
  category: 'all',
  search: '',
};

function getFilteredTransactions() {
  const search = filters.search.trim().toLowerCase();

  return state.transactions.filter(
    (item) =>
      (filters.month === 'all' || item.date.startsWith(filters.month)) &&
      (filters.type === 'all' || item.type === filters.type) &&
      (filters.category === 'all' || item.category === filters.category) &&
      (!search || (item.note ?? '').toLowerCase().includes(search)),
  );
}

// Category list depends on the selected type; "Прочее" exists in both lists
function populateCategoryFilter() {
  const types = filters.type === 'all' ? ['expense', 'income'] : [filters.type];
  const unique = new Map();
  types.forEach((type) => {
    getCategories(type).forEach(({ name, icon }) => {
      if (!unique.has(name)) {
        unique.set(name, icon);
      }
    });
  });

  const options = [...unique].map(([name, icon]) => new Option(`${icon} ${name}`, name));
  options.unshift(new Option('Все категории', 'all'));

  const select = document.getElementById('category-filter');
  select.replaceChildren(...options);
  select.value = unique.has(filters.category) ? filters.category : 'all';
  filters.category = select.value;
}

function render() {
  const transactions = getFilteredTransactions();
  const emptyMessage =
    state.transactions.length === 0 ? 'Нет операций' : 'Нет операций по выбранным фильтрам';

  renderTotals(transactions);
  document.getElementById('history-count').textContent = `Найдено: ${transactions.length}`;
  renderTransactionList(
    document.getElementById('transactions-list'),
    sortByDateDesc(transactions),
    emptyMessage,
    () => {
      filters.month = populateMonthSelect(document.getElementById('month-filter'), filters.month, true);
      render();
    },
  );
}

function resetFilters() {
  filters.month = getCurrentMonth();
  filters.type = 'all';
  filters.category = 'all';
  filters.search = '';

  populateMonthSelect(document.getElementById('month-filter'), filters.month, true);
  document.getElementById('type-filter').value = 'all';
  document.getElementById('search-filter').value = '';
  populateCategoryFilter();
  render();
}

async function init() {
  if (!(await loadTransactions())) {
    return;
  }

  populateMonthSelect(document.getElementById('month-filter'), filters.month, true);
  populateCategoryFilter();
  render();

  document.getElementById('month-filter').addEventListener('change', (e) => {
    filters.month = e.target.value;
    render();
  });
  document.getElementById('type-filter').addEventListener('change', (e) => {
    filters.type = e.target.value;
    populateCategoryFilter();
    render();
  });
  document.getElementById('category-filter').addEventListener('change', (e) => {
    filters.category = e.target.value;
    render();
  });
  document.getElementById('search-filter').addEventListener('input', (e) => {
    filters.search = e.target.value;
    render();
  });
  document.getElementById('reset-filters').addEventListener('click', resetFilters);

  // The browser may restore previous control values on reload
  resetFilters();
}

document.addEventListener('DOMContentLoaded', init);
