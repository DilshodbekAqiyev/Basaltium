// The wording of the administrator notices: what each audited change is called and which detail identifies it.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';

let describeChange: typeof import('./notifications.js').describeChange;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.SUPERADMIN_PASSWORD = 'admin-pass-123';
  ({ describeChange } = await import('./notifications.js'));
});

test('a new sale names the nakladnoy, the customer and the packs', () => {
  const notice = describeChange('Ombor', 'create', 'sale', {
    number: '3/12',
    customer: 'Farovon',
    lines: [
      { product: 'a', packs: 100 },
      { product: 'b', packs: 120 },
    ],
  });
  assert.deepEqual(notice, { title: "Sotuv qo'shildi", body: 'Ombor: №3/12 · Farovon · 220 pachka' });
});

test('a new product is named by its name', () => {
  assert.deepEqual(describeChange('Admin', 'create', 'product', { id: '1', name: 'П-40' }), { title: "Mahsulot qo'shildi", body: 'Admin: П-40' });
});

test('an edit names the record by the name inside its changes', () => {
  assert.equal(describeChange('Admin', 'update', 'raw_material', { id: '1', changes: { name: 'Щебень' } })?.body, 'Admin: Щебень');
});

test('a shift report names the date, the shift and the brigade', () => {
  const notice = describeChange('Brigadir', 'save', 'shift_report', { date: '2026-12-14', shift: 'night', brigade: 3 });
  assert.deepEqual(notice, { title: 'Smena hisoboti saqlandi', body: 'Brigadir: 2026-12-14 · tungi · 3-brigada' });
});

test('reading and signing in change nothing, so they are not announced', () => {
  for (const action of ['export', 'login', 'test', 'notify']) assert.equal(describeChange('Admin', action, 'sale', {}), null, action);
});

test('an unknown entity or action still produces a readable notice', () => {
  assert.deepEqual(describeChange('Admin', 'archive', 'widget'), { title: 'widget archive', body: 'Admin' });
});
