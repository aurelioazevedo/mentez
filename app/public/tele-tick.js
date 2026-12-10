// Relógio dos efeitos de vídeo da teleconsulta: roda em segundo plano para que o vídeo processado
// não trave quando a aba fica escondida (o navegador desacelera os temporizadores da página, não os deste worker).
let t = null;
self.onmessage = (e) => { clearInterval(t); t = null; const ms = Number(e.data) || 0; if (ms > 0) t = setInterval(() => self.postMessage(0), ms); };
