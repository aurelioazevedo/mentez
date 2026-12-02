// Processo separado da importação da base da Receita (lib/rfleads.js → start). Recebe: id da importação e mês.
import { runImport } from './rfleads.js';

const [id, month] = process.argv.slice(2);
runImport(Number(id), month).then(() => process.exit(0), (e) => { console.error('receita:', e.message); process.exit(1); });
