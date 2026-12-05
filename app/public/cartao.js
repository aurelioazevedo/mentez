// Cartão digital e link na bio: virar o cartão (QR code) e compartilhar.
(() => {
  const toast = document.querySelector('.toast');
  const say = (t) => { if (!toast) return; toast.textContent = t; toast.classList.add('on'); setTimeout(() => toast.classList.remove('on'), 2200); };
  const card = document.querySelector('[data-flip]');
  card?.addEventListener('click', () => { const on = card.classList.toggle('flip'); card.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', async () => {
    const url = b.dataset.share; const title = b.dataset.title || document.title;
    if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); say('Link copiado'); } catch { if (!toast) return; toast.innerHTML = ''; const i = document.createElement('input'); i.value = url; i.readOnly = true; i.style.cssText = 'width:min(320px,80vw);border:0;border-radius:8px;padding:6px 8px;font:inherit'; toast.append('Copie o link: ', i); toast.style.pointerEvents = 'auto'; toast.classList.add('on'); i.focus(); i.select(); setTimeout(() => { toast.classList.remove('on'); toast.style.pointerEvents = ''; }, 8000); }
  }));
})();
