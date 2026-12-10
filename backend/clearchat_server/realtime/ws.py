"""Endpoint WebSocket `<base>/ws` (§10): hello/welcome, requisições com ack/error, eventos."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import WebSocket

from .. import PROTOCOL_MAJOR
from ..auth.tokens import authenticate
from ..chatstate import load_states_since, serialize
from ..context import AppContext, ws_ctx
from ..db import execute, fetchone
from ..errors import ApiError
from ..ratelimit import Limit
from ..sync import records
from ..sync.routes import after_push, payload_flag
from ..util import client_ip, iso, utcnow
from .coordinator import access_error, revoked_reason
from .hub import Conn
from .live import LIVE_CAP
from .presence import PRESENCE_CAP

log = logging.getLogger("clearchat.ws")

WS_MAX_FRAME = 4 * 1024 * 1024
# fila de requisições por conexão (como a fila de envio do hub): acima disso → fecha 4429
WS_MAX_PENDING = 128
WS_MAX_PENDING_BYTES = 16 * 1024 * 1024
CLOSE_PROTOCOL = 4000
CLOSE_UNSUPPORTED = 4001
CLOSE_HELLO_TIMEOUT = 4002
CLOSE_UNAUTHORIZED = 4401
CLOSE_FORBIDDEN = 4403
CLOSE_SUPERSEDED = 4409
CLOSE_RATE = 4429

Handler = Callable[[AppContext, Conn, dict[str, Any]], Awaitable[dict[str, Any]]]


async def _close(ws: WebSocket, code: int, reason: str = "") -> None:
    with contextlib.suppress(Exception):
        await ws.close(code=code, reason=reason)


def _error_frame(re: Any, err: ApiError) -> dict[str, Any]:
    out: dict[str, Any] = {"t": "error", "code": err.code, "message": err.message, "details": err.details}
    if re is not None:
        out["re"] = re
    return out


# ---------------------------------------------------------------- handlers (fila sequencial)
async def h_pull(ctx: AppContext, c: Conn, d: dict[str, Any]) -> dict[str, Any]:
    since, limit = d.get("since", 0), d.get("limit")
    if not isinstance(since, int) or (limit is not None and not isinstance(limit, int)):
        raise ApiError("invalid_request", details={"field": "since/limit"})
    return await records.pull(ctx.engine, c.user_id, since, limit, payload_flag(d.get("payload")))


async def h_fetch(ctx: AppContext, c: Conn, d: dict[str, Any]) -> dict[str, Any]:
    return await records.fetch_records(ctx.engine, c.user_id, d.get("items"))


async def h_push(ctx: AppContext, c: Conn, d: dict[str, Any]) -> dict[str, Any]:
    # defesa em profundidade: revogação/ban já gravados barram o push mesmo antes do 4403 chegar aqui
    async with ctx.engine.connect() as conn:
        reason = await revoked_reason(conn, c.device_id)
    if reason is not None:
        raise access_error(reason)
    body = {k: v for k, v in d.items() if k not in ("t", "id")}
    # chat só ao vivo de outro dispositivo → o lote inteiro é recusado (§23.3)
    ctx.coordinator.live.check_push(c.user_id, c.device_id, body)
    try:
        outcome = await records.push(
            ctx.engine,
            c.user_id,
            c.device_id,
            c.can_host,
            body,
            ctx.hub.is_online,
            max_record_bytes=ctx.settings.record_max_bytes,
        )
    except ApiError as e:
        for st in e.broadcast:
            ctx.coordinator.broadcast_state(c.user_id, st)
        raise
    await after_push(ctx, c.user_id, outcome, c.device_id)
    return outcome.response


HANDLERS: dict[str, Handler] = {
    "sync.pull": h_pull,
    "sync.fetch": h_fetch,
    "sync.push": h_push,
    "host.begin": lambda ctx, c, d: ctx.coordinator.host_begin(c, d),
    "host.end": lambda ctx, c, d: ctx.coordinator.host_end(c, d),
    "host.takeover": lambda ctx, c, d: ctx.coordinator.host_takeover(c, d),
    "host.handover_cancel": lambda ctx, c, d: ctx.coordinator.handover_cancel(c, d),
    "host.release": lambda ctx, c, d: ctx.coordinator.host_release(c, d),
    "host.pin": lambda ctx, c, d: ctx.coordinator.host_pin(c, d),
    "remote.send": lambda ctx, c, d: ctx.coordinator.remote_send(c, d),
    "stream.subscribe": lambda ctx, c, d: ctx.coordinator.stream_subscribe(c, d.get("chat_ids")),
    "stream.unsubscribe": lambda ctx, c, d: ctx.coordinator.stream_unsubscribe(c, d.get("chat_ids")),
    "stream.resync": lambda ctx, c, d: ctx.coordinator.stream_resync(c, d),
    # chats só ao vivo (§23.4): na fila, em ordem com os sync.push do host (conversões, §23.8)
    "live.announce": lambda ctx, c, d: ctx.coordinator.live.announce(c, d),
    "live.withdraw": lambda ctx, c, d: ctx.coordinator.live.withdraw(c, d),
}
# rápidos, só memória: tratados na hora (não esperam a fila)
INLINE: dict[str, Handler] = {
    "remote.result": lambda ctx, c, d: ctx.coordinator.remote_result(c, d),
    # só memória; o ack entra na fila de envio na ordem dos eventos live.* (§23.4)
    "live.list": lambda ctx, c, d: ctx.coordinator.live.list_chats(c, d),
    "live.refresh": lambda ctx, c, d: ctx.coordinator.live.refresh(c, d),
    # presença (§24): só memória; o ack sai na ordem dos eventos presence da própria conexão
    "presence.update": lambda ctx, c, d: ctx.coordinator.presence.update(c, d),
}


async def _dispatch(ctx: AppContext, c: Conn, handler: Handler, msg: dict[str, Any]) -> None:
    re = msg.get("id")
    try:
        res = await handler(ctx, c, msg)
        c.send({"t": "ack", "re": re, **res})
    except ApiError as e:
        c.send(_error_frame(re, e))
    except Exception:
        log.exception("erro inesperado no WebSocket", extra={"t": msg.get("t")})
        c.send(_error_frame(re, ApiError("internal")))


class _Inbox:
    """Fila de requisições de uma conexão (o worker roda uma por vez, em ordem), limitada em quantidade e
    bytes. O sentinela de fim fica fora do limite: `finish()` nunca falha."""

    def __init__(self) -> None:
        self._q: asyncio.Queue[tuple[Handler, dict[str, Any], int] | None] = asyncio.Queue()
        self.bytes = 0

    def put(self, handler: Handler, msg: dict[str, Any], size: int) -> bool:
        """False se estourou o limite (quem chama fecha 4429)."""
        if self._q.qsize() >= WS_MAX_PENDING or self.bytes + size > WS_MAX_PENDING_BYTES:
            return False
        self.bytes += size
        self._q.put_nowait((handler, msg, size))
        return True

    async def get(self) -> tuple[Handler, dict[str, Any]] | None:
        item = await self._q.get()
        if item is None:
            return None
        self.bytes -= item[2]
        return item[0], item[1]

    def discard(self) -> int:
        """Joga fora o que ainda não começou (nunca teve ack: o cliente reenvia do outbox)."""
        n = 0
        while not self._q.empty():
            if self._q.get_nowait() is not None:
                n += 1
        self.bytes = 0
        return n

    def finish(self) -> None:
        self._q.put_nowait(None)


async def _worker(ctx: AppContext, c: Conn, inbox: _Inbox) -> None:
    while True:
        item = await inbox.get()
        # revogado (4403): o que ainda estava na fila não roda mais
        if item is None or c.revoked:
            return
        await _dispatch(ctx, c, item[0], item[1])


async def _watchdog(ctx: AppContext, c: Conn) -> None:
    idle = ctx.settings.ws_idle_timeout_s
    while not c.closed:
        await asyncio.sleep(min(1.0, idle / 4))
        if time.monotonic() - c.last_frame_at > idle:
            log.info("conexão ociosa; fechando", extra={"device_id": str(c.device_id)})
            c.close(1000, "idle_timeout")
            return


# ---------------------------------------------------------------- endpoint
async def ws_endpoint(ws: WebSocket) -> None:
    ctx = ws_ctx(ws)
    await ws.accept()
    ip = client_ip(ws.client.host if ws.client else None, ws.headers, ctx.settings)
    try:
        first = await asyncio.wait_for(ws.receive(), timeout=ctx.settings.ws_hello_timeout_s)
    except TimeoutError:
        await _close(ws, CLOSE_HELLO_TIMEOUT, "hello_timeout")
        return
    if first.get("type") == "websocket.disconnect":
        return
    try:
        hello = json.loads(first.get("text") or "")
    except ValueError:
        hello = None
    if not isinstance(hello, dict) or hello.get("t") != "hello":
        await _close(ws, CLOSE_PROTOCOL, "protocol_error")
        return
    if hello.get("protocol") != PROTOCOL_MAJOR:
        with contextlib.suppress(Exception):
            await ws.send_text(
                json.dumps(
                    _error_frame(hello.get("id"), ApiError("protocol_unsupported", details={"min": 1, "max": 1}))
                )
            )
        await _close(ws, CLOSE_UNSUPPORTED, "unsupported_protocol")
        return
    try:
        async with ctx.engine.begin() as conn:
            p = await authenticate(conn, hello.get("access_token"))
    except ApiError as e:
        code = CLOSE_FORBIDDEN if e.code in ("device_revoked", "account_disabled") else CLOSE_UNAUTHORIZED
        await _close(ws, code, e.code)
        return
    try:
        await ctx.limiter.hit([Limit(f"ws:user:{p.user_id}", 30, 60)])
    except ApiError:
        await _close(ws, CLOSE_RATE, "rate_limited")
        return

    c = Conn(ws, p.user_id, p.device_id, p.device_name, p.platform, p.client, p.can_host)
    # capacidades opcionais (§10.3): só as que o servidor entende e tem ligadas; o resto é ignorado
    caps = hello.get("caps")
    if isinstance(caps, list):
        offered = caps[:64]
        if ctx.settings.live_chats_enabled and LIVE_CAP in offered:
            c.caps.add(LIVE_CAP)
        if PRESENCE_CAP in offered:
            c.caps.add(PRESENCE_CAP)
    old = ctx.hub.register(c)
    if old is not None:
        old.close(CLOSE_SUPERSEDED, "superseded")
    inbox = _Inbox()
    overflow = False
    tasks: list[asyncio.Task[None]] = []
    try:
        # uma revogação gravada entre o authenticate e o register não achou este socket no hub: confere de
        # novo agora que ele está lá (o que vier depois disto chega pelo close_device/close_user)
        async with ctx.engine.connect() as conn:
            reason = await revoked_reason(conn, p.device_id)
        if reason is not None:
            c.revoked = True
            log.info("ws recusado: acesso revogado durante o hello", extra={"device_id": str(p.device_id)})
            await _close(ws, CLOSE_FORBIDDEN, reason)
            return
        resumed, lost, after = await ctx.coordinator.on_connect(c, hello.get("active_windows"))
        state_cursor = hello.get("state_cursor")
        if not isinstance(state_cursor, int) or isinstance(state_cursor, bool) or state_cursor < 0:
            state_cursor = 0
        async with ctx.engine.begin() as conn:
            user = await fetchone(conn, "SELECT seq, state_seq, keys_rev FROM users WHERE id = :u", {"u": p.user_id})
            states = await load_states_since(conn, p.user_id, state_cursor)
            await execute(
                conn,
                "UPDATE devices SET last_seen_at = now(), last_ip = COALESCE(CAST(:ip AS inet), last_ip) WHERE id = :d",
                {"d": p.device_id, "ip": ip},
            )
        assert user is not None
        welcome: dict[str, Any] = {
            "t": "welcome",
            "re": hello.get("id"),
            "protocol": PROTOCOL_MAJOR,
            "user_id": str(p.user_id),
            "device_id": str(p.device_id),
            "head": int(user.seq),
            "server_time": iso(utcnow()),
            "chat_states": [serialize(r, ctx.hub.is_online) for r in states],
            "state_cursor": int(user.state_seq),
            "resumed_windows": resumed,
            "lost_windows": lost,
            "keys_rev": int(user.keys_rev),
            "caps": sorted(c.caps),
        }
        if PRESENCE_CAP in c.caps:
            # estado dos outros aparelhos (§24.3); sem await até o envio, então já vale quando o app o lê
            welcome["presence"] = ctx.coordinator.presence.snapshot(c)
        c.send_front(welcome)
        c.start()
        # host com vínculos ao vivo de antes da queda: sai da tolerância e tem o prazo para reanunciar
        ctx.coordinator.live.on_welcome(c)
        for m in after:
            c.send(m)
        subs = hello.get("subscriptions")
        if isinstance(subs, list) and subs:
            with contextlib.suppress(ApiError):
                await ctx.coordinator.stream_subscribe(c, subs)
        tasks.append(asyncio.create_task(_worker(ctx, c, inbox)))
        tasks.append(asyncio.create_task(_watchdog(ctx, c)))
        log.info("ws conectado", extra={"user_id": str(p.user_id), "device_id": str(p.device_id)})

        while True:
            msg = await ws.receive()
            # revogado: nada mais do que chegar é tratado (o 4403 já está a caminho)
            if msg.get("type") == "websocket.disconnect" or c.revoked:
                break
            c.last_frame_at = time.monotonic()
            text = msg.get("text")
            if text is None:
                c.send(_error_frame(None, ApiError("invalid_request", details={"reason": "binary_frame"})))
                continue
            if len(text) > WS_MAX_FRAME:
                # antes do parse (o frame grande nem é decodificado); sem `re`, porque o id não foi lido
                c.send(_error_frame(None, ApiError("payload_too_large", details={"limit": WS_MAX_FRAME})))
                continue
            try:
                data = json.loads(text)
            except ValueError:
                c.send(_error_frame(None, ApiError("invalid_request", details={"reason": "json"})))
                continue
            if not isinstance(data, dict) or not isinstance(data.get("t"), str):
                c.send(_error_frame(None, ApiError("invalid_request")))
                continue
            t = data["t"]
            if t == "ping":
                pong: dict[str, Any] = {"t": "pong"}
                if "id" in data:
                    pong["re"] = data["id"]
                if "ts" in data:
                    pong["ts"] = data["ts"]
                c.send(pong)
            elif t == "stream.event":
                await ctx.coordinator.stream_event(c, data)
            elif t in INLINE or t in HANDLERS:
                if "id" not in data:
                    c.send(_error_frame(None, ApiError("invalid_request", details={"reason": "missing_id", "t": t})))
                elif t in INLINE:
                    await _dispatch(ctx, c, INLINE[t], data)
                elif not inbox.put(HANDLERS[t], data, len(text)):
                    log.warning("fila de requisições estourou; fechando 4429", extra={"device_id": str(c.device_id)})
                    overflow = True
                    c.close(CLOSE_RATE, "rate_limited")
                    break
            else:
                c.send(
                    _error_frame(
                        data.get("id"), ApiError("invalid_request", details={"reason": "unknown_type", "t": t})
                    )
                )
    except Exception:
        log.exception("erro na conexão WebSocket")
    finally:
        revoked = c.revoked
        if revoked or overflow:
            # nunca tiveram ack: o cliente reenvia do outbox (revogado não reenvia nada)
            inbox.discard()
        inbox.finish()
        if len(tasks) > 1:
            tasks[1].cancel()  # watchdog
        # revogado sai do hub já, sem esperar a requisição em andamento
        was_current = ctx.hub.unregister(c) if revoked else False
        for t_ in tasks:
            # o worker termina a requisição em andamento (ex.: um push) antes de sair
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await asyncio.wait_for(t_, 30)
        if not revoked:
            was_current = ctx.hub.unregister(c)
        c.close(1000)
        if c.started:
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(c.done.wait(), 1)
        await c.stop()
        if was_current:
            try:
                await ctx.coordinator.on_disconnect(c)
            except Exception:
                log.exception("erro ao tratar queda do dispositivo")
        log.info("ws desconectado", extra={"device_id": str(p.device_id)})
