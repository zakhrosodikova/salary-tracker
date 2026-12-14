# 📋 Technical Specification: Personal Finance Tracker

## 1. Project Overview

### 1.1. Objective
Create a client-side web application for personal income and expense tracking with local storage persistence.

### 1.2. Technology Stack
- **HTML5** - Semantic markup
- **CSS3** - Modern styling with CSS Grid/Flexbox, CSS variables
- **Vanilla JavaScript (ES6+)** - No frameworks or libraries
- **localStorage API** - Data persistence

### 1.3. File Structure
```
project/
├── index.html      # Main HTML structure
├── styles.css      # All styling
└── script.js       # Application logic
```

---

## 2. Data Architecture

### 2.1. Transaction Object Schema
```javascript
{
  id: string,           // UUID v4 format (e.g., "123e4567-e89b-12d3-a456-426614174000")
  type: string,         // Enum: "income" | "expense"
  amount: number,       // Positive number (always positive, sign determined by type)
  category: string,     // String from predefined categories list
  date: string,         // ISO 8601 format: "YYYY-MM-DD"
  note: string,         // Optional text (can be empty string)
  createdAt: string     // ISO timestamp: "YYYY-MM-DDTHH:mm:ss.sssZ"
}
```

### 2.2. Application State Structure
```javascript
{
  transactions: Transaction[],  // Array of all transactions
  currentMonth: string,         // Format: "YYYY-MM" for filtering
  filterType: string            // "all" | "income" | "expense"
}
```

### 2.3. localStorage Key
- **Key:** `"finance_tracker_data"`
- **Value:** JSON string of `transactions` array
- **Load:** On application initialization
- **Save:** After every add/delete operation

---

## 3. Predefined Categories

### 3.1. Expense Categories
```javascript
const EXPENSE_CATEGORIES = [
  { id: "housing", name: "Аренда / Жильё", icon: "🏠" },
  { id: "food", name: "Продукты питания", icon: "🛒" },
  { id: "utilities", name: "Коммуналка", icon: "💡" },
  { id: "subscriptions", name: "Подписки", icon: "📺" },
  { id: "transport", name: "Транспорт", icon: "🚌" },
  { id: "entertainment", name: "Развлечения", icon: "🎮" },
  { id: "health", name: "Здоровье", icon: "💊" },
  { id: "other_expense", name: "Прочее", icon: "📦" }
];
```

### 3.2. Income Categories
```javascript
const INCOME_CATEGORIES = [
  { id: "salary", name: "Зарплата", icon: "💼" },
  { id: "freelance", name: "Подработка / Фриланс", icon: "🛠️" },
  { id: "bonus", name: "Премия", icon: "🏆" },
  { id: "gifts", name: "Подарки", icon: "🎁" },
  { id: "investments", name: "Инвестиции / Дивиденды", icon: "📈" },
  { id: "other_income", name: "Прочее", icon: "📦" }
];
```

---

## 4. HTML Structure Requirements (`index.html`)

### 4.1. Semantic Structure
```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Личный Финансовый Трекер</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <!-- Main container -->
  <div class="app-container">

    <!-- Header -->
    <header class="app-header">
      <h1>💰 Финансовый Трекер</h1>
    </header>

    <!-- Dashboard Section -->
    <section class="dashboard">
      <div class="dashboard-card balance">
        <h3>Баланс</h3>
        <p class="amount" id="balance-amount">0 ₽</p>
      </div>
      <div class="dashboard-card income">
        <h3>Доходы</h3>
        <p class="amount" id="income-amount">0 ₽</p>
      </div>
      <div class="dashboard-card expense">
        <h3>Расходы</h3>
        <p class="amount" id="expense-amount">0 ₽</p>
      </div>
    </section>

    <!-- Add Transaction Form -->
    <section class="add-transaction">
      <h2>Добавить операцию</h2>
      <form id="transaction-form">
        <div class="form-group">
          <label>Тип операции</label>
          <div class="radio-group">
            <label>
              <input type="radio" name="type" value="expense" checked>
              Расход
            </label>
            <label>
              <input type="radio" name="type" value="income">
              Доход
            </label>
          </div>
        </div>

        <div class="form-group">
          <label for="amount">Сумма (₽)</label>
          <input type="number" id="amount" name="amount" min="0.01" step="0.01" required>
        </div>

        <div class="form-group">
          <label for="category">Категория</label>
          <select id="category" name="category" required>
            <!-- Options populated dynamically based on type -->
          </select>
        </div>

        <div class="form-group">
          <label for="date">Дата</label>
          <input type="date" id="date" name="date" required>
        </div>

        <div class="form-group">
          <label for="note">Комментарий (необязательно)</label>
          <input type="text" id="note" name="note" maxlength="100">
        </div>

        <button type="submit" class="btn-primary">Добавить</button>
      </form>
    </section>

    <!-- Transactions History -->
    <section class="transactions-history">
      <div class="history-header">
        <h2>История операций</h2>
        <div class="filters">
          <select id="month-filter">
            <!-- Options populated dynamically -->
          </select>
          <select id="type-filter">
            <option value="all">Все</option>
            <option value="income">Доходы</option>
            <option value="expense">Расходы</option>
          </select>
        </div>
      </div>
      <div id="transactions-list" class="transactions-list">
        <!-- Transactions rendered here -->
      </div>
    </section>

  </div>

  <script src="script.js"></script>
</body>
</html>
```

---

## 5. CSS Requirements (`styles.css`)

### 5.1. CSS Variables (Theme)
```css
:root {
  /* Colors */
  --color-primary: #4f46e5;
  --color-primary-hover: #4338ca;
  --color-income: #10b981;
  --color-expense: #ef4444;
  --color-bg: #f9fafb;
  --color-card-bg: #ffffff;
  --color-text: #1f2937;
  --color-text-secondary: #6b7280;
  --color-border: #e5e7eb;

  /* Spacing */
  --spacing-xs: 0.5rem;
  --spacing-sm: 1rem;
  --spacing-md: 1.5rem;
  --spacing-lg: 2rem;

  /* Border radius */
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: 0.75rem;

  /* Shadows */
  --shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
  --shadow-md: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
}
```

### 5.2. Layout Requirements
- **Container:** Max-width 1200px, centered
- **Dashboard:** CSS Grid with 3 columns (responsive: 1 column on mobile)
- **Form:** Vertical stack layout
- **Transactions List:** Vertical stack with cards

### 5.3. Responsive Breakpoints
```css
/* Mobile first */
/* Tablet */
@media (min-width: 768px) { ... }
/* Desktop */
@media (min-width: 1024px) { ... }
```

### 5.4. Component Styling Requirements
- **Cards:** White background, border-radius, subtle shadow
- **Buttons:** Primary color, hover state, focus state
- **Inputs:** Border, focus ring, consistent padding
- **Transaction Items:**
  - Income: Left border green, icon + details + amount
  - Expense: Left border red, icon + details + amount
  - Delete button on hover (or always visible on mobile)

---

## 6. JavaScript Requirements (`script.js`)

### 6.1. Module Structure
```javascript
// 1. Constants and Configuration
const STORAGE_KEY = 'finance_tracker_data';
const EXPENSE_CATEGORIES = [...];
const INCOME_CATEGORIES = [...];

// 2. State Management
let state = {
  transactions: [],
  currentMonth: getCurrentMonth(),
  filterType: 'all'
};

// 3. Utility Functions
function generateId() { ... }
function formatCurrency(amount) { ... }
function formatDate(dateString) { ... }
function getCurrentMonth() { ... }

// 4. LocalStorage Functions
function loadFromStorage() { ... }
function saveToStorage() { ... }

// 5. DOM Manipulation Functions
function updateDashboard() { ... }
function renderTransactions() { ... }
function populateCategories(type) { ... }
function populateMonthFilter() { ... }

// 6. Event Handlers
function handleFormSubmit(event) { ... }
function handleDeleteTransaction(id) { ... }
function handleTypeChange(type) { ... }
function handleMonthFilterChange(month) { ... }
function handleTypeFilterChange(type) { ... }

// 7. Initialization
function init() { ... }
document.addEventListener('DOMContentLoaded', init);
```

### 6.2. Function Specifications

#### `generateId(): string`
- Returns UUID v4 format string
- Use `crypto.randomUUID()` if available, fallback to manual generation

#### `formatCurrency(amount: number): string`
- Input: 50000
- Output: "50 000 ₽"
- Use `Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })`

#### `formatDate(dateString: string): string`
- Input: "2026-12-14"
- Output: "14 дек 2026"
- Use `Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })`

#### `loadFromStorage(): void`
- Read from localStorage
- Parse JSON
- Update `state.transactions`
- Handle errors (corrupted data, missing key)

#### `saveToStorage(): void`
- Stringify `state.transactions`
- Write to localStorage
- Handle quota exceeded errors

#### `updateDashboard(): void`
- Calculate totals for current month and filter
- Update DOM elements: `#balance-amount`, `#income-amount`, `#expense-amount`
- Apply color coding (green for positive, red for negative balance)

#### `renderTransactions(): void`
- Filter transactions by `currentMonth` and `filterType`
- Sort by date (newest first)
- Generate HTML for each transaction
- Insert into `#transactions-list`
- Show "Нет операций" message if empty

#### `populateCategories(type: string): void`
- Clear `#category` select
- Populate with appropriate categories based on `type`
- Format: `<option value="categoryName">🏠 Аренда / Жильё</option>`

#### `populateMonthFilter(): void`
- Extract unique months from transactions
- Sort descending (newest first)
- Include current month even if no transactions
- Update `#month-filter` select

#### `handleFormSubmit(event: Event): void`
- Prevent default
- Extract form data
- Validate amount > 0
- Create transaction object
- Add to `state.transactions`
- Save to localStorage
- Reset form
- Update UI
- Set default date to today

#### `handleDeleteTransaction(id: string): void`
- Confirm deletion (optional, can skip for simplicity)
- Filter out transaction by id
- Save to localStorage
- Update UI

#### `handleTypeChange(type: string): void`
- Update category select options
- No state change needed (form is ephemeral)

#### `handleMonthFilterChange(month: string): void`
- Update `state.currentMonth`
- Re-render dashboard and transactions

#### `handleTypeFilterChange(type: string): void`
- Update `state.filterType`
- Re-render dashboard and transactions

### 6.3. Initialization Sequence
```javascript
function init() {
  // 1. Load data from localStorage
  loadFromStorage();

  // 2. Set default date to today
  const dateInput = document.getElementById('date');
  dateInput.value = new Date().toISOString().split('T')[0];

  // 3. Populate initial categories
  populateCategories('expense');

  // 4. Populate month filter
  populateMonthFilter();

  // 5. Render initial UI
  updateDashboard();
  renderTransactions();

  // 6. Attach event listeners
  document.getElementById('transaction-form').addEventListener('submit', handleFormSubmit);
  document.getElementById('month-filter').addEventListener('change', (e) => handleMonthFilterChange(e.target.value));
  document.getElementById('type-filter').addEventListener('change', (e) => handleTypeFilterChange(e.target.value));

  // 7. Listen for type radio changes
  document.querySelectorAll('input[name="type"]').forEach(radio => {
    radio.addEventListener('change', (e) => handleTypeChange(e.target.value));
  });
}
```

---

## 7. Feature Details

### 7.1. Transaction Addition Flow
1. User selects type (expense/income)
2. Category dropdown updates automatically
3. User enters amount (validated: > 0)
4. User selects category (required)
5. User selects date (defaults to today)
6. User optionally enters note (max 100 chars)
7. User clicks "Добавить"
8. Transaction is created with unique ID
9. Data saved to localStorage
10. Dashboard updates
11. Transaction list updates
12. Form resets (date stays as today)

### 7.2. Transaction Deletion Flow
1. User clicks delete button on transaction
2. Transaction removed from state
3. Data saved to localStorage
4. Dashboard updates
5. Transaction list updates

### 7.3. Filtering Logic
- **Month filter:** Shows transactions for selected month only
- **Type filter:**
  - "all": Show both income and expense
  - "income": Show only income
  - "expense": Show only expense
- **Combined:** Both filters apply simultaneously

### 7.4. Dashboard Calculations
For current month and active filter:
- **Income Total:** Sum of all income transactions
- **Expense Total:** Sum of all expense transactions
- **Balance:** Income Total - Expense Total

---

## 8. Error Handling

### 8.1. Required Validations
- Amount must be > 0
- Amount must be a valid number
- Category must be selected
- Date must be valid ISO format

### 8.2. localStorage Error Handling
- **Quota Exceeded:** Show alert "Не удалось сохранить данные. Очистите хранилище."
- **Parse Error:** Reset to empty array, show warning
- **Write Error:** Log to console, continue operation

### 8.3. Edge Cases
- Empty state: Show "Нет операций" message
- No transactions for selected month: Show appropriate message
- Very large numbers: Format with spaces (e.g., "1 000 000 ₽")

---

## 9. Accessibility Requirements

### 9.1. Semantic HTML
- Use proper heading hierarchy (h1, h2, h3)
- Use `<label>` for all form inputs
- Use `<button>` for actions, not `<div>`

### 9.2. Keyboard Navigation
- All interactive elements must be focusable
- Form submission via Enter key
- Tab order must be logical

### 9.3. Color Contrast
- Ensure WCAG AA compliance (4.5:1 ratio)
- Don't rely solely on color to convey information

### 9.4. ARIA Labels
- Add `aria-label` to icon-only buttons (delete button)
- Use `aria-live` for dynamic content updates (optional)

---

## 10. Performance Considerations

### 10.1. Rendering
- Use document fragments for batch DOM updates
- Avoid unnecessary re-renders
- Debounce filter changes if needed (optional)

### 10.2. Memory
- Clear event listeners on component unmount (not applicable for SPA)
- Limit transaction history (optional: keep last 1000 transactions)

---

## 11. Testing Checklist

### 11.1. Functional Tests
- [ ] Add income transaction
- [ ] Add expense transaction
- [ ] Delete transaction
- [ ] Filter by month
- [ ] Filter by type
- [ ] Dashboard calculations correct
- [ ] Data persists after page reload
- [ ] Form validation works

### 11.2. UI Tests
- [ ] Responsive on mobile (320px+)
- [ ] Responsive on tablet (768px+)
- [ ] Responsive on desktop (1024px+)
- [ ] Categories update on type change
- [ ] Delete button visible/accessible
- [ ] Empty state displays correctly

### 11.3. Edge Cases
- [ ] Add transaction with note
- [ ] Add transaction without note
- [ ] Very large amount (1,000,000+)
- [ ] Very small amount (0.01)
- [ ] Multiple transactions same day
- [ ] localStorage full scenario

---

## 12. Implementation Notes for Claude Code

### 12.1. Code Quality
- Use modern JavaScript (ES6+): const/let, arrow functions, template literals
- Use meaningful variable and function names
- Add comments for complex logic
- Keep functions small and focused (single responsibility)

### 12.2. CSS Best Practices
- Use CSS variables for theming
- BEM naming convention (optional but recommended)
- Mobile-first approach
- Avoid !important

### 12.3. HTML Best Practices
- Semantic tags (section, article, header, etc.)
- Proper form labels and inputs
- Alt text for images (if any)

### 12.4. Deliverables
Provide three complete, ready-to-use files:
1. `index.html` - Complete HTML structure
2. `styles.css` - Complete styling
3. `script.js` - Complete application logic

All files should be production-ready, fully functional, and require no modifications to work.

---

## 13. Success Criteria

The application is complete when:
- ✅ All three files are provided
- ✅ Application runs without errors in modern browsers
- ✅ All CRUD operations work (Create, Read, Delete)
- ✅ Data persists across page reloads
- ✅ Responsive design works on all screen sizes
- ✅ All categories are available
- ✅ Dashboard shows correct calculations
- ✅ Filters work correctly
- ✅ Form validation prevents invalid data
- ✅ UI is clean, modern, and intuitive

---

**End of Specification**