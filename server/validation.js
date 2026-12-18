'use strict';

const { getCategories } = require('./categories');

const MAX_NOTE_LENGTH = 100;
const MAX_AMOUNT = 1e12;

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  // Rejects dates like 2026-02-31 that Date silently rolls over
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isValidMonth(value) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

// Returns { value } with a normalized transaction (amount in kopecks) or { error }
function validateTransaction(input) {
  if (typeof input !== 'object' || input === null) {
    return { error: 'Ожидался объект операции.' };
  }

  const { type, amount, category, date } = input;
  const note = input.note ?? '';

  if (type !== 'income' && type !== 'expense') {
    return { error: 'Тип должен быть income или expense.' };
  }

  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    return { error: 'Сумма должна быть положительным числом.' };
  }

  const amountCents = Math.round(amount * 100);
  if (amountCents <= 0) {
    return { error: 'Сумма слишком мала.' };
  }

  if (!getCategories(type).includes(category)) {
    return { error: 'Неизвестная категория для этого типа операции.' };
  }

  if (!isValidDate(date)) {
    return { error: 'Дата должна быть в формате YYYY-MM-DD.' };
  }

  if (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH) {
    return { error: `Комментарий должен быть строкой до ${MAX_NOTE_LENGTH} символов.` };
  }

  return { value: { type, amountCents, category, date, note: note.trim() } };
}

module.exports = { validateTransaction, isValidMonth, isValidDate };
