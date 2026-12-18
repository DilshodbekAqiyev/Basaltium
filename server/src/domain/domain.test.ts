import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentShift, generateRotation, isoDate, daysInMonth } from './time.js';
import { canReadShift, canWriteShift } from '../services/permissions.js';
import { computeMonthReport, closingBalances } from './report.js';
import { fixtureInput } from '../export/testFixtures.js';
import type { BrigadeNumber } from './types.js';
import { defaultGrants } from './permissionRegistry.js';

const TZ = 'Asia/Tashkent'; // UTC+5

test('currentShift: day 08:00-20:00, night 20:00-08:00 belongs to start date', () => {
  // 2026-11-10 07:59 local = 02:59Z → previous date night
  assert.deepEqual(currentShift(new Date('2026-11-10T02:59:00Z'), TZ), { date: '2026-11-09', shift: 'night' });
  assert.deepEqual(currentShift(new Date('2026-11-10T03:00:00Z'), TZ), { date: '2026-11-10', shift: 'day' });
  assert.deepEqual(currentShift(new Date('2026-11-10T14:59:00Z'), TZ), { date: '2026-11-10', shift: 'day' });
  assert.deepEqual(currentShift(new Date('2026-11-10T15:00:00Z'), TZ), { date: '2026-11-10', shift: 'night' });
  // 2027-01-01 04:30 local is still the night shift that started on Dec 31
  assert.deepEqual(currentShift(new Date('2026-12-31T23:30:00Z'), TZ), { date: '2026-12-31', shift: 'night' });
  assert.deepEqual(currentShift(new Date('2027-01-01T03:30:00Z'), TZ), { date: '2027-01-01', shift: 'day' });
});

for (const pattern of ['2-2-4', '1-1-2'] as const) {
  test(`rotation ${pattern}: exactly one brigade per shift every day, fair split`, () => {
    const dates = Array.from({ length: daysInMonth(2026, 11) }, (_, i) => isoDate(2026, 11, i + 1));
    const order: BrigadeNumber[] = [3, 1, 4, 2];
    const rows = generateRotation(pattern, '2026-11-01', order, dates);
    for (const date of dates) {
      assert.equal(rows.filter((r) => r.date === date && r.shift === 'day').length, 1, `${date} day`);
      assert.equal(rows.filter((r) => r.date === date && r.shift === 'night').length, 1, `${date} night`);
    }
    assert.equal(rows.find((r) => r.date === '2026-11-01' && r.shift === 'day')?.brigade, 3);
    const counts = order.map((b) => rows.filter((r) => r.brigade === b).length);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 2, `counts ${counts}`);
  });
}

test('permissions: brigadier writes only own brigade, past/current, scheduled, unlocked', () => {
  const base = {
    user: { role: 'brigadier' as const, brigade: 1 as BrigadeNumber, perms: defaultGrants('brigadier') },
    target: { date: '2026-11-10', shift: 'day' as const, brigade: 1 as BrigadeNumber },
    scheduledBrigade: null,
    monthLocked: false,
    now: { date: '2026-11-10', shift: 'night' as const },
  };
  assert.equal(canWriteShift(base).allowed, true);
  assert.equal(canWriteShift({ ...base, target: { ...base.target, brigade: 2 } }).allowed, false);
  assert.equal(canWriteShift({ ...base, now: { date: '2026-11-09', shift: 'night' } }).allowed, false, 'future');
  assert.equal(canWriteShift({ ...base, scheduledBrigade: 3 }).allowed, false, 'schedule');
  assert.equal(canWriteShift({ ...base, scheduledBrigade: 1 }).allowed, true);
  assert.equal(canWriteShift({ ...base, monthLocked: true }).allowed, false, 'locked');
  const admin = { ...base, user: { role: 'superadmin' as const, brigade: null, perms: defaultGrants('superadmin') } };
  assert.equal(canWriteShift({ ...admin, target: { ...base.target, brigade: 4 }, scheduledBrigade: 2 }).allowed, true);
  assert.equal(canWriteShift({ ...admin, monthLocked: true }).allowed, false);
});

test('report: totals, closings, tons and allocations are consistent', () => {
  const report = computeMonthReport(fixtureInput());
  assert.equal(report.days, 30);
  const raw1 = report.rawSections[0].rows[0];
  const daySum = raw1.days.reduce<number>((acc, d) => acc + d.slice(1).reduce<number>((a, v) => a + (v ?? 0), 0), 0);
  assert.equal(raw1.total, daySum);
  assert.equal(raw1.closing, raw1.opening + raw1.incoming - raw1.total);
  assert.equal(raw1.opening, 12000);

  const p = report.productSections[0].rows[0];
  assert.equal(p.closing, p.opening + p.produced - p.sales);
  const m3 = (1200 * 600 * 50 * 8 * p.packs) / 1e9;
  assert.ok(Math.abs(p.m3 - m3) < 1e-9);
  assert.ok(Math.abs(p.tons - (m3 * 40) / 1000) < 1e-9);

  const allocSum = report.productGrandTotal.allocations[0];
  assert.ok(Math.abs(allocSum - report.rawSections[0].rows[0].total) < 1e-6, 'allocations add up to raw total');
  assert.equal(report.allocationItems.length, 9);

  const chem = report.rawSections[1];
  const excluded = chem.rows.find((r) => r.item.excludeFromSubtotal)!;
  assert.equal(chem.subtotal!.total, chem.rows.reduce((a, r) => a + r.total, 0) - excluded.total);

  const closing = closingBalances(report);
  assert.equal(closing.raw[raw1.item.id], raw1.closing);
  assert.equal(closing.raw['raw13'], undefined, 'utilities without stock are not carried');
});

test('permissions: added brigades skip the schedule but keep time, lock and isolation rules', () => {
  const base = {
    user: { role: 'brigadier' as const, brigade: 5, perms: defaultGrants('brigadier') },
    target: { date: '2026-11-10', shift: 'day' as const, brigade: 5 },
    scheduledBrigade: 1,
    monthLocked: false,
    now: { date: '2026-11-10', shift: 'night' as const },
  };
  assert.equal(canWriteShift(base).allowed, true, 'a shift scheduled for a core brigade is open to an added brigade');
  assert.equal(canWriteShift({ ...base, now: { date: '2026-11-09', shift: 'night' } }).allowed, false, 'future');
  assert.equal(canWriteShift({ ...base, monthLocked: true }).allowed, false, 'locked');
  assert.equal(canWriteShift({ ...base, target: { ...base.target, brigade: 1 } }).allowed, false, 'other brigade');

  const brigadier = (brigade: number) => ({ role: 'brigadier' as const, brigade });
  const hidden = new Set([1, 2, 3, 4]);
  const shown = new Set([1, 2, 3, 4, 5]);
  assert.equal(canReadShift(brigadier(1), 2, hidden), true, 'core brigadiers see each other');
  assert.equal(canReadShift(brigadier(5), 5, hidden), true);
  assert.equal(canReadShift(brigadier(5), 1, hidden), false, 'hidden added brigade is sandboxed');
  assert.equal(canReadShift(brigadier(1), 5, hidden), false);
  assert.equal(canReadShift(brigadier(5), 1, shown), true, 'shown added brigade reads like a core one');
  assert.equal(canReadShift(brigadier(1), 5, shown), true);
  assert.equal(canReadShift({ role: 'superadmin', brigade: null }, 5, hidden), true);
});
