// Formatação das mensagens do WhatsApp:
// 1) converte o Markdown que a IA às vezes usa (**negrito**, __itálico__, # títulos, [texto](link)) para o formato do WhatsApp
//    (*negrito*, _itálico_) e remove asteriscos soltos, que apareciam como "**07/12";
// 2) quebra respostas longas em 2 ou 3 mensagens curtas, como uma pessoa escreve, com o "digitando…" antes de cada uma.

export function waFormat(text) {
  let t = String(text || '').replace(/\r/g, '');
  t = t.replace(/^#{1,6}\s+(.+)$/gm, '*$1*'); // títulos viram uma linha em negrito
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1: $2'); // [texto](link) → texto: link
  t = t.replace(/\*{2,}([^*\n]+?)\*{2,}/g, '*$1*'); // **negrito** / ***negrito*** → *negrito*
  t = t.replace(/__([^_\n]+?)__/g, '_$1_');
  // cada linha: negrito do WhatsApp precisa de pares *texto* colados no texto; o que sobrar é removido
  t = t.split('\n').map((line) => {
    let l = line.replace(/\*{2,}/g, '*').replace(/^\s*\*\s+/, '• '); // "* item" de lista vira marcador
    const pos = []; for (let i = 0; i < l.length; i++) if (l[i] === '*') pos.push(i);
    if (pos.length % 2) { const k = pos.pop(); l = l.slice(0, k) + l.slice(k + 1); } // asterisco sem par: sai
    // pares *…*: o negrito do WhatsApp exige o texto colado nos asteriscos (espaços vão para fora)
    let out = ''; let from = 0;
    for (let j = 0; j < pos.length; j += 2) {
      const a = pos[j]; const b = pos[j + 1]; const inner = l.slice(a + 1, b);
      const lead = inner.match(/^\s*/)[0]; const trail = inner.match(/\s*$/)[0]; const core = inner.trim();
      out += l.slice(from, a) + (core ? `${lead}*${core}*${trail}` : inner); from = b + 1;
    }
    return (out + l.slice(from)).replace(/\*\s*\*/g, '');
  }).join('\n');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

// Divide em até 3 mensagens pelos parágrafos (juntando os muito curtos); listas ficam inteiras.
export function bubbles(text, max = 3) {
  const paras = String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paras.length <= 1) return paras;
  const out = [];
  for (const p of paras) {
    const last = out[out.length - 1];
    if (last && (last.length < 60 || p.length < 40 || /^(\d+[.)]|•|-|\d️⃣)/.test(p) || /:\s*$/.test(last))) out[out.length - 1] = `${last}\n\n${p}`;
    else out.push(p);
  }
  while (out.length > max) { const b = out.pop(); out[out.length - 1] += `\n\n${b}`; }
  return out;
}

// Tempo de "digitando…" proporcional ao tamanho (1,2 s a 4,5 s)
export const typingMs = (s) => Math.max(1200, Math.min(4500, String(s || '').length * 30));
