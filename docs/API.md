# Basaltium API contract

Base path: `/api`. Auth: httpOnly cookie `basaltium_session` (JWT), set by login; send requests with `credentials: 'include'`.

Every JSON response uses one envelope:

```ts
type Ok<T> = { success: true; data: T };
type Fail = { success: false; error: { message: string; code: string; details?: unknown } };
```

HTTP codes: 400 validation (`code: 'VALIDATION'`, `details` = zod issues), 401 `UNAUTHENTICATED`,
403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `CONFLICT` / `LOCKED`, 500 `INTERNAL`. Messages are in Uzbek (Latin).

## Domain

- 4 brigades (`1|2|3|4`). Shifts: `day` = 08:00–20:00, `night` = 20:00–08:00 next morning; a night shift belongs to the
  date it **starts** on. Time zone Asia/Tashkent.
- Roles: `superadmin` (everything) and `brigadier` (bound to one brigade). A brigadier may only write
  `raw_use` / `product_out` entries of **their own brigade**, only for shifts that are not in the future, only in an
  unlocked month, and — when a schedule exists for that shift — only if their brigade is assigned to it.
  Everyone signed in may read everything.
- Entry kinds: `raw_use` (brigade consumed raw material, per shift), `product_out` (brigade produced packs, per shift),
  `raw_in` (warehouse received raw material, per day, column С "КИРИМ"), `product_sale` (warehouse sold packs, per day,
  column С "СОТУВ"). Warehouse kinds are superadmin-only for now.

## Types

```ts
type Role = 'superadmin' | 'brigadier';
type Shift = 'day' | 'night';
type BrigadeNumber = 1 | 2 | 3 | 4;
type NormDisplay = 'number' | 'dash' | 'blank';

interface UserDto { id: string; username: string; fullName: string; role: Role; brigade: BrigadeNumber | null;
  active: boolean; lastLoginAt: string | null; createdAt: string }

interface RawMaterialDto { id: string; name: string; unit: string; section: 'stone' | 'chemical' | 'utility';
  order: number; norm: number | null; normDisplay: NormDisplay; perTonDisplay: NormDisplay; trackStock: boolean;
  excludeFromSubtotal: boolean; allocate: boolean; hiddenInExport: boolean; active: boolean }

interface ProductDto { id: string; name: string; length: number; width: number; thickness: number; density: number;
  perPack: number; section: 'main' | 'nk'; order: number; active: boolean }

interface SettingsDto {
  brigades: { number: BrigadeNumber; name: string; brigadierName: string; code: string }[]; // code = initial, e.g. 'Д'
  warehouse: { rawManagerName: string; rawHeader: string; rawCode: string;
               productManagerName: string; productHeader: string; productCode: string };
  texts: { lineName: string; rawApprovalDateLine: string; rawApproveWord: string; rawApproverLine: string;
           rawSignatures: string[]; productApproveWord: string; productApproverLine: string;
           productApproverLineRight: string; productSignatures: string[]; productSignaturesRight: string[] };
}
type QtyMap = Record<string /* itemId */, number>;
```

## Endpoints

### Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/login` | `{ username, password }` | `{ user: UserDto }` (sets cookie) |
| POST | `/auth/logout` | – | `{}` |
| GET | `/auth/me` | – | `{ user: UserDto }` or 401 |
| PUT | `/auth/password` | `{ currentPassword, newPassword }` (min 6) | `{}` |

### Users (superadmin)
| GET | `/users` | – | `UserDto[]` |
| POST | `/users` | `{ username, fullName, password, role, brigade }` | `UserDto` |
| PATCH | `/users/:id` | any of `{ fullName, role, brigade, active, password }` | `UserDto` |
| DELETE | `/users/:id` | – | `{}` (cannot delete yourself) |

### Settings
| GET | `/settings` | – | `SettingsDto` |
| PUT | `/settings` (superadmin) | `SettingsDto` | `SettingsDto` |

### Catalog
| GET | `/catalog` | – | `{ raws: RawMaterialDto[]; products: ProductDto[] }` (sorted by section, order) |
| POST | `/catalog/raws` (sa) | RawMaterialDto without id | `RawMaterialDto` |
| PATCH | `/catalog/raws/:id` (sa) | partial | `RawMaterialDto` |
| DELETE | `/catalog/raws/:id` (sa) | – | `{}` (soft: sets active=false if entries exist) |
| PUT | `/catalog/raws/reorder` (sa) | `{ ids: string[] }` | `RawMaterialDto[]` |
| same four for `/catalog/products` |

### Shifts and schedule
| GET | `/shift/current` | – | `{ date, shift, brigade: BrigadeNumber \| null, serverTime }` |
| GET | `/schedule?year&month` | – | `{ assignments: { date, shift, brigade }[] }` |
| PUT | `/schedule` (sa) | `{ assignments: { date, shift, brigade: BrigadeNumber \| null }[] }` (null = clear) | same as GET for touched months |
| POST | `/schedule/generate` (sa) | `{ year, month, pattern: '2-2-4' \| '1-1-2', anchorDate, order: BrigadeNumber[4] }` | `{ assignments }` |

### Shift reports (brigade entries)
| GET | `/shift-reports?date&shift&brigade` | – | `ShiftReportDto` |
| PUT | `/shift-reports` | `{ date, shift, brigade, raw_use: Record<id, number \| null>, product_out: Record<id, number \| null> }` (null/empty removes) | `ShiftReportDto` |
| GET | `/shift-reports/list?year&month[&brigade]` | – | `ShiftSummaryDto[]` |

```ts
interface ShiftReportDto { date: string; shift: Shift; brigade: BrigadeNumber; scheduledBrigade: BrigadeNumber | null;
  locked: boolean; canEdit: boolean; reason: string | null; raw_use: QtyMap; product_out: QtyMap;
  updatedAt: string | null; updatedBy: string | null }
interface ShiftSummaryDto { date: string; shift: Shift; brigade: BrigadeNumber; packs: number; tons: number;
  rawItems: number; productItems: number; updatedAt: string; updatedBy: string }
```

### Warehouse (superadmin)
| GET | `/warehouse?date` | – | `{ date, locked, raw_in: QtyMap, product_sale: QtyMap }` |
| PUT | `/warehouse` | `{ date, raw_in: Record<id, number \| null>, product_sale: Record<id, number \| null> }` | same |

### Periods (months)
| GET | `/periods/:year/:month` | – | `{ year, month, locked, rawOpening: QtyMap, productOpening: QtyMap, rawOpeningAuto: QtyMap, productOpeningAuto: QtyMap }` (explicit vs. carried from previous month's closing) |
| PUT | `/periods/:year/:month/openings` (sa) | `{ rawOpening: Record<id, number \| null>, productOpening: Record<id, number \| null> }` | same as GET |
| POST | `/periods/:year/:month/lock` (sa) | `{ locked: boolean }` | same as GET |

### Reports
| GET | `/reports/:year/:month` | – | `MonthReportDto` (see `server/src/domain/report.ts` `MonthReport`; items serialized as DTOs) |
| GET | `/reports/:year/:month/export` | – | `.xlsx` file (attachment), identical layout to the original workbook |
| GET | `/dashboard?year&month` | – | `DashboardDto` |

```ts
interface DashboardDto {
  year: number; month: number; producedTons: number; producedPacks: number; producedM3: number;
  brigades: { number: BrigadeNumber; name: string; code: string; packs: number; tons: number; shifts: number }[];
  daily: { date: string; tons: number; byBrigade: number[] }[];        // tons produced per day, per brigade
  norms: { id: string; name: string; unit: string; norm: number | null; actual: number | null }[]; // per tonne
  current: { date: string; shift: Shift; brigade: BrigadeNumber | null };
  locked: boolean;
}
```

Note: dashboard tons are computed from packs **produced** in the month (shop-floor view). The report/xlsx
tons follow the original workbook formula, where "пачка" (H) equals the month-end balance (`=Z`), so the two
figures differ whenever opening stock or sales are non-zero.

### Audit (superadmin)
| GET | `/audit?limit=100&before=<iso>` | – | `{ id, createdAt, username, action, entity, details }[]` |
