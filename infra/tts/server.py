# Mentez · serviço de voz (TTS) com Kokoro, código aberto, rodando na própria VPS (sem custo por uso).
# POST /synth {"text": "...", "voice": "pm_alex", "speed": 1.0, "pause": 0.35}  ->  audio/mpeg (MP3 CBR 48 kbps, mono, 24 kHz)
#   cabeçalho X-Duration: duração em segundos (exata: CBR sem cabeçalhos ID3/Xing, os trechos podem ser emendados)
# GET /health -> ok
# Um pedido de cada vez (o modelo usa 1 processador; os outros esperam na fila).
import json
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from kokoro import KPipeline

RATE = 24000
KBPS = 48
VOICES = {'pm_alex', 'pf_dora', 'pm_santa'}
PIPE = KPipeline(lang_code='p', repo_id='hexgrad/Kokoro-82M')
LOCK = threading.Lock()


def synth(text, voice, speed, pause):
    parts = []
    for _, _, audio in PIPE(text, voice=voice, speed=speed):
        a = audio.numpy() if hasattr(audio, 'numpy') else np.asarray(audio)
        parts.append(a.astype(np.float32))
    wav = np.concatenate(parts) if parts else np.zeros(int(RATE * 0.2), dtype=np.float32)
    wav = np.concatenate([wav, np.zeros(int(RATE * max(0.0, min(pause, 2.0))), dtype=np.float32)])
    pcm = (np.clip(wav, -1.0, 1.0) * 32767).astype('<i2').tobytes()
    mp3 = subprocess.run(
        ['ffmpeg', '-loglevel', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
         '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'],
        input=pcm, capture_output=True, check=True).stdout
    return mp3, len(mp3) * 8 / (KBPS * 1000)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def reply(self, code, body, ctype='text/plain', extra=None):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health':
            return self.reply(200, b'ok')
        self.reply(404, b'nao encontrado')

    def do_POST(self):
        if self.path != '/synth':
            return self.reply(404, b'nao encontrado')
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if n <= 0 or n > 20000:
                return self.reply(413, b'texto vazio ou grande demais')
            req = json.loads(self.rfile.read(n))
            text = str(req.get('text') or '').strip()[:6000]
            voice = req.get('voice') if req.get('voice') in VOICES else 'pm_alex'
            speed = min(1.3, max(0.8, float(req.get('speed') or 1.0)))
            pause = float(req.get('pause') or 0.35)
            if not text:
                return self.reply(400, b'texto vazio')
            with LOCK:
                mp3, dur = synth(text, voice, speed, pause)
            self.reply(200, mp3, 'audio/mpeg', {'X-Duration': f'{dur:.3f}'})
        except Exception as e:
            self.reply(500, str(e)[:300].encode())


if __name__ == '__main__':
    print('TTS: pronto na porta 8000', flush=True)
    ThreadingHTTPServer(('0.0.0.0', 8000), Handler).serve_forever()
