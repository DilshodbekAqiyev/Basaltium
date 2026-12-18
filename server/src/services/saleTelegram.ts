// The nakladnoy goes to the Telegram of the person who wrote it, as a PDF, the moment it is saved: the warehouse manager
// gets his own nakladnoys and nobody else's. (The administrators hear about every sale from the audit notices.)
import type { Actor } from '../lib/auth.js';
import { User } from '../models/User.js';
import type { SaleView } from './sales.js';
import { sendDocument, telegramEnabled } from './telegram.js';

/** The PDF and the upload together never hold the request that saved the nakladnoy for longer than this. */
const SEND_WAIT_MS = 8_000;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms).unref());

async function send(actor: Actor, sale: SaleView, change: 'create' | 'update'): Promise<void> {
  const row = await User.findById(actor.id).select('telegramChatId').lean();
  if (!row?.telegramChatId) return;
  const { buildNakladnoyPdf } = await import('../export/nakladnoyPdf.js');
  const buffer = await buildNakladnoyPdf(sale);
  const note = change === 'create' ? 'yangi' : "o'zgartirildi";
  await sendDocument(row.telegramChatId, `nakladnoy_${sale.number.replace(/[^\w.-]/g, '-')}.pdf`, buffer, `Накладной ${sale.number} · ${sale.customer} (${note})`);
}

/** Best effort: a slow or failing Telegram never fails the save. The administrators are left out: they get the audit notice. */
export async function sendSaleToCreator(actor: Actor, sale: SaleView, change: 'create' | 'update'): Promise<void> {
  if (!telegramEnabled() || actor.role === 'superadmin') return;
  await Promise.race([
    send(actor, sale, change).catch((err: unknown) => {
      process.stderr.write(`[sale-telegram] ${err instanceof Error ? err.message : String(err)}\n`);
    }),
    wait(SEND_WAIT_MS),
  ]);
}
