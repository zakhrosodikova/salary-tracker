'use strict';

const MONTHS_IN_CHART = 6;
const CHART_COLORS = ['#7c4dff', '#ff9f1c', '#e91e8c', '#12b886', '#3b82f6', '#d6c9a8', '#9ca3af', '#14b8a6'];
let selectedMonth = getCurrentMonth();

function shiftMonth(month, delta) {
  const date = parseDate(`${month}-01`);
  date.setMonth(date.getMonth() + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthTransactions(month) {
  return state.transactions.filter((item) => item.date.startsWith(month));
}

// Returns [{ name, icon, total }] sorted by total, biggest first
function groupByCategory(transactions, type) {
  const totals = new Map();
  transactions
    .filter((item) => item.type === type)
    .forEach((item) => {
      totals.set(item.category, (totals.get(item.category) ?? 0) + Math.round(item.amount * 100));
    });

  return [...totals]
    .map(([name, kopecks]) => ({
      name,
      icon: getCategories(type).find((category) => category.name === name)?.icon ?? '📦',
      total: kopecks / 100,
    }))
    .sort((a, b) => b.total - a.total);
}

function createDonut(rows, sum) {
  // Builds conic-gradient stops: each category gets a slice proportional to its share
  let start = 0;
  const stops = rows.map((row, index) => {
    const end = start + (row.total / sum) * 100;
    const stop = `${CHART_COLORS[index % CHART_COLORS.length]} ${start}% ${end}%`;
    start = end;
    return stop;
  });

  const donut = createElement('div', 'donut');
  donut.style.background = `conic-gradient(${stops.join(', ')})`;
  donut.setAttribute('role', 'img');
  donut.setAttribute('aria-label', 'Диаграмма по категориям');

  const center = createElement('div', 'donut__center');
  center.append(createElement('span', 'donut__caption', 'Всего'), createElement('strong', 'donut__sum', formatCurrency(sum)));
  donut.append(center);
  return donut;
}

function renderBreakdown(containerId, transactions, type) {
  const container = document.getElementById(containerId);
  const rows = groupByCategory(transactions, type);

  if (rows.length === 0) {
    container.replaceChildren(createElement('p', 'empty-state', 'Нет данных за этот месяц'));
    return;
  }

  const sum = rows.reduce((acc, row) => acc + row.total, 0);
  const list = createElement('div', 'bars');

  rows.forEach((row, index) => {
    const percent = (row.total / sum) * 100;
    const item = createElement('div', 'bar');
    item.style.setProperty('--bar-color', CHART_COLORS[index % CHART_COLORS.length]);

    const label = createElement('div', 'bar__label');
    label.append(
      createElement('span', 'bar__name', `${row.icon} ${row.name}`),
      createElement('span', 'bar__value', `${formatCurrency(row.total)} · ${Math.round(percent)}%`),
    );

    const track = createElement('div', 'bar__track');
    const fill = createElement('div', 'bar__fill');
    fill.style.width = `${percent}%`;
    track.append(fill);

    item.append(label, track);
    list.append(item);
  });

  container.replaceChildren(createDonut(rows, sum), list);
}

function renderMonthsChart() {
  const months = Array.from({ length: MONTHS_IN_CHART }, (_, index) =>
    shiftMonth(selectedMonth, index - (MONTHS_IN_CHART - 1)),
  );
  const data = months.map((month) => ({ month, ...calcTotals(getMonthTransactions(month)) }));
  const max = Math.max(...data.flatMap((item) => [item.income, item.expense]), 0);

  const chart = document.getElementById('months-chart');
  const fragment = document.createDocumentFragment();

  data.forEach((item) => {
    const column = createElement('div', 'months-chart__column');
    const bars = createElement('div', 'months-chart__bars');

    ['income', 'expense'].forEach((type) => {
      const bar = createElement('div', `months-chart__bar months-chart__bar--${type}`);
      // Zero values stay a thin line so the column is still visible
      bar.style.height = max > 0 ? `${(item[type] / max) * 100}%` : '0%';
      bar.title = `${type === 'income' ? 'Доходы' : 'Расходы'}: ${formatCurrency(item[type])}`;
      bars.append(bar);
    });

    column.append(bars, createElement('span', 'months-chart__label', formatMonth(item.month).split(' ')[0].slice(0, 3)));
    fragment.append(column);
  });

  chart.replaceChildren(fragment);
}

function render() {
  const transactions = getMonthTransactions(selectedMonth);

  renderTotals(transactions);
  renderBreakdown('expense-breakdown', transactions, 'expense');
  renderBreakdown('income-breakdown', transactions, 'income');
  renderMonthsChart();
}

async function init() {
  if (!(await loadTransactions())) {
    return;
  }

  const select = document.getElementById('month-filter');
  selectedMonth = populateMonthSelect(select, selectedMonth);
  render();

  select.addEventListener('change', (e) => {
    selectedMonth = e.target.value;
    render();
  });
}

document.addEventListener('DOMContentLoaded', init);
