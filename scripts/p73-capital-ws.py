#!/usr/bin/env python3
"""P73-E — Capital.com WebSocket market-data test (stdlib only, no packages).
Connects to wss://api-streaming-capital.backend-capital.com/connect, authenticates
with CST/X-SECURITY-TOKEN from the demo REST session, subscribes to market + OHLC
for the XAUUSD epic, and reports frame statistics. READ-ONLY — never sends trading
destinations. Tokens are passed via env vars and never printed or written."""
import base64, hashlib, json, os, socket, ssl, struct, sys, time, collections

HOST = "api-streaming-capital.backend-capital.com"
PORT = 443
CST = os.environ.get("CST", "")
SEC = os.environ.get("SEC", "")
EPIC = os.environ.get("P73_EPIC", "CS.D.XAUUSD.TODAY.IP")
OUT = os.environ.get("P73_OUT", "/home/z/my-project/download/p73_capitalcom")
DUR = int(os.environ.get("P73_WS_SEC", "120"))

def ws_connect():
    raw = socket.create_connection((HOST, PORT), timeout=15)
    ctx = ssl.create_default_context()
    s = ctx.wrap_socket(raw, server_hostname=HOST)
    key = base64.b64encode(os.urandom(16)).decode()
    req = (f"GET /connect HTTP/1.1\r\nHost: {HOST}\r\nUpgrade: websocket\r\n"
           f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
           f"Origin: https://open-api.capital.com\r\n\r\n")
    s.sendall(req.encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = s.recv(4096)
        if not chunk: raise RuntimeError("handshake EOF")
        buf += chunk
    head, _, rest = buf.partition(b"\r\n\r\n")
    if b"101" not in head.split(b"\r\n")[0]:
        raise RuntimeError("handshake rejected: " + head[:200].decode(errors="replace"))
    return s, rest

def send_text(s, obj):
    data = json.dumps(obj).encode()
    mask = os.urandom(4)
    hdr = bytearray([0x81])
    n = len(data)
    if n < 126: hdr.append(0x80 | n)
    elif n < 65536: hdr.append(0x80 | 126); hdr += struct.pack(">H", n)
    else: hdr.append(0x80 | 127); hdr += struct.pack(">Q", n)
    hdr += mask
    payload = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
    s.sendall(bytes(hdr) + payload)

_buf = b""
def recv_msg(s):
    global _buf
    def need(n):
        global _buf
        while len(_buf) < n:
            c = s.recv(65536)
            if not c: raise ConnectionError("closed")
            _buf += c
    need(2)
    b1, b2 = _buf[0], _buf[1]
    op = b1 & 0x0F
    masked = b2 & 0x80
    n = b2 & 0x7F
    off = 2
    if n == 126: need(4); n = struct.unpack(">H", _buf[2:4])[0]; off = 4
    elif n == 127: need(10); n = struct.unpack(">Q", _buf[2:10])[0]; off = 10
    if masked: need(off + 4); off += 4
    need(off + n)
    payload = _buf[off:off+n]
    _buf = _buf[off+n:]
    if op == 0x9:  # ping -> pong
        mask = os.urandom(4); p = payload
        h = bytearray([0x8A, 0x80 | len(p)]) + mask
        s.sendall(bytes(h) + bytes(b ^ mask[i % 4] for i, b in enumerate(p)))
        return recv_msg(s)
    if op == 0xA: return recv_msg(s)   # pong: skip
    if op in (0x8,): raise ConnectionError("close frame")
    return payload.decode(errors="replace")

def main():
    summary = {"host": HOST, "epic": EPIC, "duration_sec": DUR, "events": collections.Counter(),
               "first_market_frame": None, "first_ohlc_frame": None, "errors": []}
    s, rest = ws_connect()
    if rest: globals()["_buf"] = rest
    auth = {"destination": "authentication", "correlationId": "p73-auth",
            "cst": CST, "securityToken": SEC}
    send_text(s, auth)
    send_text(s, {"destination": "market.subscribe", "correlationId": "p73-mkt",
                  "cst": CST, "securityToken": SEC, "payload": {"epics": [EPIC]}})
    send_text(s, {"destination": "OHLCMarketData.subscribe", "correlationId": "p73-ohlc",
                  "cst": CST, "securityToken": SEC,
                  "payload": {"epics": [EPIC], "resolutions": ["MINUTE", "MINUTE_5"], "type": "classic"}})
    t0 = time.time()
    last_ping = t0
    while time.time() - t0 < DUR:
        try:
            msg = recv_msg(s)
        except (ConnectionError, socket.timeout) as e:
            summary["errors"].append(f"{type(e).__name__}: {e}")
            break
        now = time.time() - t0
        if now - (last_ping - t0) > 300:
            send_text(s, {"destination": "ping", "correlationId": "p73-ping"})
            last_ping = time.time()
        try:
            j = json.loads(msg)
        except Exception:
            continue
        dest = j.get("destination") or j.get("status") or "unknown"
        summary["events"][dest] += 1
        if dest in ("market.event", "PRICE") and summary["first_market_frame"] is None:
            summary["first_market_frame"] = j
        if dest == "ohlc.event" and summary["first_ohlc_frame"] is None:
            summary["first_ohlc_frame"] = j
    try:
        send_text(s, {"destination": "market.unsubscribe", "correlationId": "x",
                      "cst": CST, "securityToken": SEC, "payload": {"epics": [EPIC]}})
    except Exception:
        pass
    s.close()
    summary["events"] = dict(summary["events"])
    os.makedirs(OUT, exist_ok=True)
    # scrub token values defensively before writing
    blob = json.dumps(summary, indent=1)
    if CST: blob = blob.replace(CST, "***")
    if SEC: blob = blob.replace(SEC, "***")
    open(os.path.join(OUT, "ws-summary.json"), "w").write(blob)
    print(blob)

if __name__ == "__main__":
    main()
