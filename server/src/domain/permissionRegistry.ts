// The one list of everything a role can be allowed to do. The admin screen, the menu, the route guards and the
// in-route checks all read it, so a new page or action is added HERE once: it then shows up in the permission grid by
// itself (with its defaults) and can be switched on or off per role and per user.
import { ROLES, type Role } from './types.js';

export const PERM_ACTIONS = ['create', 'read', 'update', 'delete'] as const;
export type PermAction = (typeof PERM_ACTIONS)[number];

/** Allowed actions per permission key, e.g. { sales: ['read', 'create'] }. */
export type Grants = Record<string, readonly PermAction[]>;

export interface Label {
  uz: string;
  ru: string;
  en: string;
}

export interface PermissionDef {
  /** Stable id used in the database and in code: `can(user, key, action)`. Never rename one. */
  key: string;
  /** Id of the group (section of the site) it is listed under. */
  group: string;
  label: Label;
  /** Which of the four actions mean something here (the grid only shows these). */
  actions: readonly PermAction[];
  /** Who has it out of the box, as letters of c/r/u/d. The admin always has everything. */
  defaults: Partial<Record<Role, string>>;
}

export interface PermissionGroup {
  id: string;
  label: Label;
}

const l = (uz: string, ru: string, en: string): Label => ({ uz, ru, en });

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  { id: 'overview', label: l('Bosh sahifa', 'Главная', 'Dashboard') },
  { id: 'production', label: l('Ishlab chiqarish', 'Производство', 'Production') },
  { id: 'people', label: l('Xodimlar va ish haqi', 'Сотрудники и зарплата', 'People and pay') },
  { id: 'warehouse', label: l('Ombor', 'Склад', 'Warehouse') },
  { id: 'sales', label: l('Sotuv', 'Продажи', 'Sales') },
  { id: 'spares', label: l('Ichki ombor', 'Внутренний склад', 'Internal warehouse') },
  { id: 'reference', label: l("Ma'lumotnomalar va me'yorlar", 'Справочники и нормы', 'Reference data and norms') },
  { id: 'admin', label: l('Boshqaruv', 'Администрирование', 'Administration') },
];

const R = 'r';
const CRUD = 'crud';

export const PERMISSIONS: readonly PermissionDef[] = [
  { key: 'dashboard', group: 'overview', label: l('Bosh sahifa', 'Главная страница', 'Dashboard page'), actions: ['read'], defaults: { brigadier: R, director: R, warehouse: R, ceo: R } },
  { key: 'dashboard.finished', group: 'overview', label: l("Tayyor mahsulot qoldig'i va sotuv kartalari", 'Карточки остатка и продаж', 'Finished-goods stock and sales cards'), actions: ['read'], defaults: { director: R, warehouse: R, ceo: R } },
  { key: 'dashboard.insights', group: 'overview', label: l("Qo'shimcha statistika (tahlillar)", 'Дополнительная статистика', 'Extra insights'), actions: ['read'], defaults: { director: R, ceo: R } },

  { key: 'shifts', group: 'production', label: l('Smena hisoboti (kiritish va tarix)', 'Сменный отчёт (ввод и история)', 'Shift reports (entry and history)'), actions: ['read', 'update'], defaults: { brigadier: 'ru', director: R, warehouse: R, ceo: R } },
  { key: 'report', group: 'production', label: l('Oylik hisobot', 'Месячный отчёт', 'Monthly report'), actions: ['read'], defaults: { brigadier: R, director: R, warehouse: R, ceo: R } },
  { key: 'schedule', group: 'production', label: l('Smena jadvali', 'График смен', 'Shift schedule'), actions: ['create', 'read', 'update'], defaults: { brigadier: R, director: 'cru', warehouse: R } },

  { key: 'plan', group: 'production', label: l('Ishlab chiqarish rejasi (sahifa va bosh sahifadagi karta)', 'План производства (страница и карточка на главной)', 'Production plan (page and dashboard card)'), actions: ['read', 'update'], defaults: { director: 'ru', ceo: R } },
  { key: 'downtime', group: 'production', label: l("To'xtab qolish (downtime) hisobi", 'Учёт простоев', 'Downtime log'), actions: ['create', 'read', 'delete'], defaults: { brigadier: 'cr', director: 'crd', ceo: R } },
  { key: 'scrap', group: 'production', label: l('Brak hisobi', 'Учёт брака', 'Scrap log'), actions: ['create', 'read', 'delete'], defaults: { brigadier: 'cr', director: 'crd', ceo: R, warehouse: R } },

  { key: 'attendance', group: 'people', label: l('Tabel (davomat)', 'Табель', 'Attendance sheet'), actions: ['create', 'read', 'update'], defaults: { brigadier: 'cru', director: R, ceo: R, hr: R } },
  { key: 'pay', group: 'people', label: l("Ish haqi (stavka, qo'shimcha soat, fond)", 'Зарплата (ставки, доп. часы, фонд)', 'Pay (rates, extra hours, fund)'), actions: ['read', 'update'], defaults: { director: 'ru', ceo: R } },

  { key: 'warehouse', group: 'warehouse', label: l('Ombor: kunlik kirim', 'Склад: ежедневный приход', 'Warehouse: daily intake'), actions: ['read', 'update'], defaults: { director: 'ru' } },
  { key: 'warehouse.productSales', group: 'warehouse', label: l('Ombor: kunlik sotuv ustuni', 'Склад: колонка продаж за день', 'Warehouse: daily sales column'), actions: ['update'], defaults: {} },
  { key: 'shiftApproval', group: 'warehouse', label: l("Smena hisobotini tasdiqlash (Telegram va sahifa)", 'Подтверждение сменных отчётов (Telegram и страница)', 'Approving shift reports (Telegram and page)'), actions: ['read', 'update'], defaults: { warehouse: 'ru', director: R } },
  { key: 'receipts', group: 'warehouse', label: l('Xom ashyo kirimi', 'Приход сырья', 'Raw-material receipts'), actions: ['create', 'read', 'update', 'delete'], defaults: { director: CRUD } },
  { key: 'openings', group: 'warehouse', label: l('Oy boshi qoldiqlari', 'Остатки на начало месяца', 'Opening balances'), actions: ['update'], defaults: { director: 'u' } },
  { key: 'periodLock', group: 'warehouse', label: l('Oyni yopish va ochish', 'Закрытие и открытие месяца', 'Closing and reopening a month'), actions: ['update'], defaults: {} },
  { key: 'stock', group: 'warehouse', label: l("Tayyor mahsulot qoldig'i", 'Остаток готовой продукции', 'Finished-goods stock'), actions: ['read'], defaults: { director: R, warehouse: R, sales: R } },

  { key: 'sales', group: 'sales', label: l('Sotuv (nakladnoylar)', 'Продажи (накладные)', 'Sales (waybills)'), actions: ['create', 'read', 'update', 'delete'], defaults: { director: R, warehouse: 'cru', sales: 'cru' } },

  { key: 'debts', group: 'sales', label: l("Mijozlar qarzdorligi (to'lovlar)", 'Задолженность клиентов (платежи)', 'Customer debts (payments)'), actions: ['create', 'read', 'delete'], defaults: { director: R, ceo: R, sales: 'crd' } },

  { key: 'spares', group: 'spares', label: l('Ichki ombor (ehtiyot qismlar)', 'Внутренний склад (запчасти)', 'Internal warehouse (spare parts)'), actions: ['create', 'read', 'update', 'delete'], defaults: { director: R, ceo: R, spares: CRUD } },

  { key: 'catalog', group: 'reference', label: l("Ma'lumotnomalar sahifasi", 'Страница справочников', 'Reference data page'), actions: ['read'], defaults: {} },
  { key: 'products', group: 'reference', label: l('Mahsulot navlari', 'Сорта продукции', 'Product grades'), actions: ['create', 'update', 'delete'], defaults: { brigadier: 'c', warehouse: 'c', sales: 'c' } },
  { key: 'rawMaterials', group: 'reference', label: l('Xom ashyo turlari', 'Виды сырья', 'Raw-material types'), actions: ['create', 'update', 'delete'], defaults: {} },
  { key: 'norms', group: 'reference', label: l("Me'yorlar", 'Нормы', 'Norms'), actions: ['read', 'update'], defaults: {} },

  { key: 'users', group: 'admin', label: l('Foydalanuvchilar', 'Пользователи', 'Users'), actions: ['create', 'read', 'update', 'delete'], defaults: {} },
  { key: 'settings', group: 'admin', label: l('Sozlamalar', 'Настройки', 'Settings'), actions: ['read', 'update'], defaults: {} },
  { key: 'translations', group: 'admin', label: l('Tarjimalar', 'Переводы', 'Translations'), actions: ['read', 'update', 'delete'], defaults: {} },
  { key: 'audit', group: 'admin', label: l('Audit jurnali', 'Журнал аудита', 'Audit log'), actions: ['read'], defaults: {} },
  { key: 'notifications', group: 'admin', label: l("Bildirishnomalar (qo'ng'iroqcha, push): har kim o'ziga kelganini ko'radi", 'Уведомления (колокольчик, push): каждый видит только свои', 'Notifications (bell, push): everyone sees only their own'), actions: ['read'], defaults: { brigadier: R, director: R, warehouse: R } },
  { key: 'biometric', group: 'admin', label: l('Biometrik kirish (barmoq izi / yuz) mobil ilovada', 'Биометрический вход (отпечаток / лицо) в приложении', 'Biometric sign-in (fingerprint / face) in the mobile app'), actions: ['update'], defaults: {} },
  { key: 'telegramAdmin', group: 'admin', label: l('Telegram bot sozlamalari va sinov', 'Настройки Telegram-бота', 'Telegram bot setup and tests'), actions: ['update'], defaults: {} },
  { key: 'permissions', group: 'admin', label: l('Ruxsatlar sahifasi', 'Страница прав доступа', 'Permissions page'), actions: ['read', 'update'], defaults: {} },
];

const BY_KEY = new Map(PERMISSIONS.map((p) => [p.key, p]));
const LETTER_TO_ACTION: Record<string, PermAction> = { c: 'create', r: 'read', u: 'update', d: 'delete' };

export const isPermissionKey = (key: string): boolean => BY_KEY.has(key);

const actionsOfLetters = (letters: string | undefined): PermAction[] =>
  [...(letters ?? '')].map((ch) => LETTER_TO_ACTION[ch]).filter((a): a is PermAction => a !== undefined);

/** Out-of-the-box grants of a role (the admin gets every action of every key). */
export function defaultGrants(role: Role): Grants {
  const grants: Record<string, readonly PermAction[]> = {};
  for (const def of PERMISSIONS) grants[def.key] = role === 'superadmin' ? def.actions : actionsOfLetters(def.defaults[role]).filter((a) => def.actions.includes(a));
  return grants;
}

/** Drops unknown keys and actions a key does not have; keeps the canonical create/read/update/delete order. */
export function cleanGrants(input: unknown): Record<string, PermAction[]> {
  const out: Record<string, PermAction[]> = {};
  if (typeof input !== 'object' || input === null) return out;
  for (const [key, value] of Object.entries(input)) {
    const def = BY_KEY.get(key);
    if (!def || !Array.isArray(value)) continue;
    out[key] = PERM_ACTIONS.filter((a) => def.actions.includes(a) && value.includes(a));
  }
  return out;
}

/** A role's saved grants win over its defaults key by key, so a key added later still gets its defaults. */
export function roleGrants(role: Role, saved: unknown): Grants {
  if (role === 'superadmin') return defaultGrants(role);
  return { ...defaultGrants(role), ...cleanGrants(saved) };
}

/** One user's grants: the role's, with the person's own per-key overrides on top. */
export function userGrants(role: Role, savedRole: unknown, savedUser: unknown): Grants {
  if (role === 'superadmin') return defaultGrants(role);
  return { ...roleGrants(role, savedRole), ...cleanGrants(savedUser) };
}

export interface Grantee {
  role: Role;
  perms: Grants;
}

/** The single yes/no every guard asks. The admin can never be locked out, whatever is saved. */
export function can(user: Grantee, key: string, action: PermAction): boolean {
  return user.role === 'superadmin' || (user.perms[key]?.includes(action) ?? false);
}

export const assignableRoles = (): readonly Role[] => ROLES.filter((r) => r !== 'superadmin');
