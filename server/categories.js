'use strict';

// Must stay in sync with the lists in public/common.js
const EXPENSE_CATEGORIES = [
  'Аренда / Жильё',
  'Продукты питания',
  'Коммуналка',
  'Подписки',
  'Транспорт',
  'Развлечения',
  'Здоровье',
  'Прочее',
];

const INCOME_CATEGORIES = [
  'Зарплата',
  'Подработка / Фриланс',
  'Премия',
  'Подарки',
  'Инвестиции / Дивиденды',
  'Прочее',
];

function getCategories(type) {
  return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

module.exports = { getCategories };
