/** All user-visible strings live here. Add hi.ts with the same shape for Hindi. */
export const en = {
  app: { name: 'Money Manager' },
  common: {
    add: 'Add', save: 'Save', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', undo: 'Undo',
    search: 'Search', filter: 'Filter', today: 'Today', yesterday: 'Yesterday', thisWeek: 'This week', thisMonth: 'This month',
    custom: 'Custom', all: 'All', home: 'Home', business: 'Business', income: 'Income', expense: 'Expense',
    net: 'Net', amount: 'Amount', date: 'Date', note: 'Note', category: 'Category', mode: 'Payment mode',
    confirmDeleteTitle: 'Delete this?', confirmDeleteBody: 'This cannot be undone.', deleted: 'Deleted',
    saved: 'Saved', comingSoon: 'Coming in phase {phase}', emptyTitle: 'Nothing here yet', viewAll: 'View all',
    total: 'Total', from: 'From', to: 'To', entries: '{n} entries', allTime: 'All time',
  },
  modes: { cash: 'Cash', upi: 'UPI', bank: 'Bank', card: 'Card' },
  status: { paid: 'Paid', due: 'Due', overdue: 'Overdue', upcoming: 'Upcoming', partial: 'Partially paid' },
  tabs: { home: 'Home', expenses: 'Expenses', income: 'Income', reports: 'Reports', more: 'More' },
  modules: {
    expenses: 'Expenses', income: 'Income', dailybook: 'Daily Book', family: 'Family Money', workers: 'Workers & Salary', notes: 'Notes',
    debts: 'Udhaar (Debts)', emi: 'EMIs & Loans', rentals: 'Room Rentals', reports: 'Reports', settings: 'Settings', categories: 'Categories',
  },
  dashboard: {
    todayTitle: 'Today', monthTitle: 'This month', alertsTitle: 'Needs attention', modulesTitle: 'Modules',
    quickAddTitle: 'Quick add',
    quickExpense: '− Expense', quickIncome: '+ Income', quickSale: "🍦 Today's sale", quickFamily: '👪 Family money',
    quickSalary: '+ Salary', quickNote: '+ Note',
    overdueEmis: 'Overdue EMIs', emisDueSoon: 'EMIs due in 7 days', rentsDue: 'Rent due / overdue',
    salaryPending: 'Salary owed to workers', udhaarGet: "You'll get", udhaarGive: "You'll give",
    noAlerts: 'All clear — nothing due.',
  },
  form: {
    newExpense: 'New expense', newIncome: 'New income', editExpense: 'Edit expense', editIncome: 'Edit income',
    todaysSale: "Today's sale",
    forWhat: 'For what? (e.g. milk, auto fare)', fromWhere: 'Note (optional)', billPhoto: 'Bill photo (optional)',
    camera: '📷 Camera', gallery: '🖼️ Gallery', removePhoto: 'Remove',
    amountRequired: 'Enter an amount', invalidAmount: 'Check the amount',
    scope: 'Home or business', person: 'From', 
  },
  list: {
    emptyExpense: 'No expenses in this period.', emptyIncome: 'No income in this period.',
    addExpense: 'Add expense', addIncome: 'Add income', dayTotal: 'Day total', periodTotal: 'Total in this list',
    longPressHint: 'Tap to edit · long-press to delete',
  },
  daily: {
    title: 'Daily Book', totalBalance: 'Total balance', todayIn: 'In', todayOut: 'Out', dayBalance: "Day's balance",
    openingBalance: 'Opening balance', setOpening: 'Set opening balance', openingHint: 'Money you had before you started using the app.',
    cashOut: '− OUT', cashIn: '+ IN', empty: 'No entries on this day.', prev: 'Previous day', next: 'Next day',
    autoEntry: 'Added from {module}',
  },
  family: {
    title: 'Family Money', addPerson: 'Add family member', name: 'Name', phone: 'Phone (optional)', relation: 'Relation',
    relations: 'Father,Mother,Brother,Sister,Son,Daughter,Wife,Husband,Other',
    received: '+ Money received', thisMonth: 'This month', total: 'Total received', toReturn: 'To return',
    needToReturn: 'Need to return this money?', needToReturnHint: 'If yes, it is saved in Udhaar so you can mark it repaid later.',
    gift: 'Given to me', loan: 'To return', pending: 'Pending {amount}', returned: 'Returned',
    empty: 'Add your father, brother or anyone in the family who gives you money.', emptyHistory: 'No money received yet.',
    deletePerson: 'Delete {name}? Their past entries stay in your income.', monthTotal: 'Month total',
  },
  categories: {
    title: 'Categories', add: 'Add category', namePlaceholder: 'New category name', rename: 'Rename',
    archived: 'Hidden — it is used by old entries', restore: 'Show again', expenseHome: 'Home expenses', expenseBusiness: 'Business expenses', incomeAll: 'Income',
  },
  more: { title: 'More' },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Strings = Widen<typeof en>;
