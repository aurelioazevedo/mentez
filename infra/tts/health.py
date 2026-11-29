import sys
import urllib.request

try:
    sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5).read() == b'ok' else 1)
except Exception:
    sys.exit(1)
