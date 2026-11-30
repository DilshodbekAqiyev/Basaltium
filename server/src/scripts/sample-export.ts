// Writes a sample monthly workbook from fixture data: `npx tsx src/scripts/sample-export.ts out.xlsx`.
import { writeFile } from 'node:fs/promises';
import { computeMonthReport } from '../domain/report.js';
import { buildMonthWorkbook } from '../export/exporter.js';
import { fixtureInput, fixtureSettings } from '../export/testFixtures.js';

const target = process.argv[2] ?? 'sample-export.xlsx';
const empty = process.argv.includes('--empty');
const input = fixtureInput();
if (empty) input.quantities.clear();
const report = computeMonthReport(input);
const buffer = await buildMonthWorkbook(report, fixtureSettings);
await writeFile(target, buffer);
process.stdout.write(`Wrote ${target} (${buffer.length} bytes)\n`);
