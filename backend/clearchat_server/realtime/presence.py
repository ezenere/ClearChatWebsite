"""Presença dos aparelhos (SYNC_PROTOCOL §24): cada app conta, por `presence.update`, se o usuário está nele
(`active`), quais chats estão à vista (`chats`) e, nos hosts, as pendências esperando o usuário
(`attention`); o servidor repassa o estado às outras conexões do usuário que declararam `caps: ["presence"]`.

Nada daqui é persistido (banco, disco, filas) nem vai ao log além de contagens: o estado fica só na
própria conexão (`Conn.presence`) enquanto ela é a atual do dispositivo no hub. Uma conexão substituída
(`superseded`) leva o estado embora sem avisar ninguém — a nova reenvia pelo `presence.update` — e a
queda da conexão atual vira `online: false` para os outros. Reinício do servidor apaga tudo. Um processo
só (o que segura as conexões WebSocket) — ver docs/ARCHITECTURE.md."""

from __future__ import annotations

import logging
import math
import time
from dataclasses import dataclass, field, replace
from typing import Any

from ..errors import ApiError, rate_limited
from ..util import iso, json_dumps, utcnow
from .hub import Conn, Hub

log = logging.getLogger("clearchat.presence")

PRESENCE_CAP = "presence"
# limites do contrato (§17.1)
PRESENCE_MAX_CHATS = 8
PRESENCE_MAX_ATTENTION = 32
PRESENCE_ID_MAX_CHARS = 64
# por conexão, em memória (§17.1): quantidade por janela deslizante em s
PRESENCE_MAX_PER_MIN = 60
PRESENCE_RATE_WINDOW_S = 60.0
ATTENTION_KINDS = frozenset({"approval", "question", "retry"})


@dataclass(frozen=True)
class PresenceState:
    """Estado inteiro de um dispositivo (cada `presence.update` aceito substitui o anterior). `at` (hora do
    servidor da última mudança) não entra na comparação: estado igual ao anterior não é mudança."""

    active: bool
    chats: tuple[str, ...]
    attention: tuple[tuple[str, str, str], ...]  # (chat_id, kind, request_id)
    at: str = field(default="", compare=False)


def _now() -> str:
    s = iso(utcnow())
    assert s is not None
    return s


def _invalid(fld: str) -> ApiError:
    return ApiError("invalid_request", details={"field": fld})


def _id_ok(v: Any) -> bool:
    return isinstance(v, str) and 1 <= len(v) <= PRESENCE_ID_MAX_CHARS


def parse_update(data: dict[str, Any]) -> tuple[bool, tuple[str, ...], tuple[tuple[str, str, str], ...]]:
    """Valida o corpo de um `presence.update` (§24.2). Tudo ou nada: qualquer campo fora do formato recusa o
    frame inteiro. Campos extras (do frame ou de um item de `attention`) são ignorados."""
    active, chats, attention = data.get("active"), data.get("chats"), data.get("attention")
    if not isinstance(active, bool):
        raise _invalid("active")
    # o tamanho vem antes dos itens: lista enorme nem é percorrida
    if not isinstance(chats, list) or len(chats) > PRESENCE_MAX_CHATS or not all(_id_ok(x) for x in chats):
        raise _invalid("chats")
    if not isinstance(attention, list) or len(attention) > PRESENCE_MAX_ATTENTION:
        raise _invalid("attention")
    items: list[tuple[str, str, str]] = []
    for raw in attention:
        if (
            not isinstance(raw, dict)
            or not _id_ok(raw.get("chat_id"))
            or raw.get("kind") not in ATTENTION_KINDS
            or not _id_ok(raw.get("request_id"))
        ):
            raise _invalid("attention")
        items.append((raw["chat_id"], raw["kind"], raw["request_id"]))
    return active, tuple(chats), tuple(items)


def _body(c: Conn, online: bool, st: PresenceState) -> dict[str, Any]:
    """Um `Presence` (§24.3): o corpo do evento `presence` e a unidade de `welcome.presence`."""
    return {
        "device_id": str(c.device_id),
        "name": c.device_name,
        "online": online,
        "active": st.active,
        "chats": list(st.chats),
        "attention": [{"chat_id": cid, "kind": kind, "request_id": rid} for cid, kind, rid in st.attention],
        "at": st.at,
    }


class PresenceRegistry:
    def __init__(self, hub: Hub) -> None:
        self.hub = hub

    def _send_others(self, c: Conn, msg: dict[str, Any]) -> None:
        """Conexões do usuário com a cap, menos a do próprio dispositivo."""
        s = json_dumps(msg)
        for o in self.hub.user_conns(c.user_id):
            if PRESENCE_CAP in o.caps and o is not c and o.device_id != c.device_id:
                o.send(s)

    def _rate(self, c: Conn) -> None:
        now = time.monotonic()
        dq = c.presence_rate
        while dq and now - dq[0] > PRESENCE_RATE_WINDOW_S:
            dq.popleft()
        if len(dq) >= PRESENCE_MAX_PER_MIN:
            raise rate_limited(math.ceil(PRESENCE_RATE_WINDOW_S - (now - dq[0])))
        dq.append(now)

    # ------------------------------------------------------------------ cliente → servidor
    async def update(self, c: Conn, data: dict[str, Any]) -> dict[str, Any]:
        """`presence.update` (§24.2). Inválido ou acima do limite: o estado anterior continua."""
        if PRESENCE_CAP not in c.caps:
            raise ApiError("invalid_request", details={"reason": "caps_required", "cap": PRESENCE_CAP})
        # conexão substituída ou fechando: o estado dela não vale (e ninguém mandaria o `online: false`)
        if c.closed or c.revoked or self.hub.get(c.device_id) is not c:
            raise ApiError("invalid_request", details={"reason": "connection_closed"})
        # a taxa conta também os frames inválidos (abuso não sai de graça)
        self._rate(c)
        active, chats, attention = parse_update(data)
        new = PresenceState(active, chats, attention)
        if c.presence == new:
            return {}  # nada mudou: nenhum evento (e o `at` guardado continua o da última mudança)
        new = replace(new, at=_now())
        c.presence = new
        self._send_others(c, {"t": "presence", **_body(c, True, new)})
        log.debug(
            "presence.update",
            extra={"device_id": str(c.device_id), "active": active, "chats": len(chats), "attention": len(attention)},
        )
        return {}

    # ------------------------------------------------------------------ servidor → cliente
    def snapshot(self, c: Conn) -> list[dict[str, Any]]:
        """`welcome.presence`: o estado atual dos OUTROS dispositivos do usuário conectados que já mandaram
        `presence.update` (§24.3), em ordem de device_id."""
        out = [
            _body(o, True, o.presence)
            for o in self.hub.user_conns(c.user_id)
            if o is not c and o.device_id != c.device_id and o.presence is not None and not (o.closed or o.revoked)
        ]
        out.sort(key=lambda m: m["device_id"])
        return out

    def on_disconnect(self, c: Conn) -> None:
        """A conexão ATUAL do dispositivo saiu do hub (queda, logout, revogação): `online: false` aos outros
        e o estado é esquecido. Quem nunca mandou presença não gera nada. Se o dispositivo já voltou com outra
        conexão (a saída foi só a troca), não manda offline: a nova reenvia o estado."""
        st, c.presence = c.presence, None
        if st is None or self.hub.is_online(c.device_id):
            return
        gone = PresenceState(False, (), (), _now())
        self._send_others(c, {"t": "presence", **_body(c, False, gone)})
        log.debug("presence.offline", extra={"device_id": str(c.device_id)})
