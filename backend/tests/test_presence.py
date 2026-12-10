"""Presença dos aparelhos (SYNC_PROTOCOL §24): cap no hello/welcome, `presence.update` (validação, limite de
taxa, só com a cap), evento `presence` às outras conexões do usuário com a cap, `online: false` na queda
(logout/revogação inclusos) e nada ao ser substituída (superseded), `welcome.presence` com o estado dos outros."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import pytest

CAPS = ["presence"]
EMAIL = "pres@example.com"
ATT = {"chat_id": "c1", "kind": "approval", "request_id": "r1"}


def upd(active: bool = True, chats: Any = None, attention: Any = None) -> dict[str, Any]:
    return {
        "active": active,
        "chats": ["c1"] if chats is None else chats,
        "attention": [] if attention is None else attention,
    }


def gone(device_id: str, name: str) -> dict[str, Any]:
    return {"device_id": device_id, "name": name, "online": False, "active": False, "chats": [], "attention": []}


async def trio(srv: Any) -> tuple[Any, Any, Any, Any, Any, Any]:
    """Três dispositivos do mesmo usuário: a ("PC") e b ("Notebook") com a cap, e `leg` sem a cap."""
    a = await srv.signup(EMAIL)
    b = await srv.login(EMAIL, name="Notebook")
    leg = await srv.login(EMAIL, name="Antigo")
    ca, _ = await srv.ws(a, caps=CAPS)
    cb, _ = await srv.ws(b, caps=CAPS)
    cl, _ = await srv.ws(leg)
    return a, b, leg, ca, cb, cl


async def test_cap_accepted_and_returned(srv):
    a = await srv.signup(EMAIL)
    b = await srv.login(EMAIL, name="Notebook")
    c = await srv.login(EMAIL, name="Outro")
    d = await srv.login(EMAIL, name="Quarto")
    _, w = await srv.ws(a, caps=CAPS)
    assert w["caps"] == ["presence"] and w["presence"] == []
    # junto com outra cap (ordenadas) e ignorando as desconhecidas
    _, w = await srv.ws(b, caps=["coisa_nova", "presence", "live_chats"])
    assert w["caps"] == ["live_chats", "presence"]
    # sem a cap (ou só com outra): nada de presence no welcome
    _, w = await srv.ws(c)
    assert w["caps"] == [] and "presence" not in w
    _, w = await srv.ws(d, caps=["live_chats"])
    assert w["caps"] == ["live_chats"] and "presence" not in w


async def test_cap_independent_of_live_chats_switch(make_server):
    srv = await make_server(live_chats_enabled=False)
    a = await srv.signup()
    c, w = await srv.ws(a, caps=["live_chats", "presence"])
    assert w["caps"] == ["presence"]
    await c.ack("presence.update", **upd())


async def test_update_relayed_to_other_cap_connections_only(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    # outro usuário com a cap: nunca recebe
    z = await srv.signup("outro@example.com")
    cz, _ = await srv.ws(z, caps=CAPS)
    r = await ca.ack("presence.update", **upd(True, ["c1", "c2"], [ATT]))
    assert r == {"t": "ack", "re": r["re"]}
    ev = await cb.event("presence")
    at = ev.pop("at")
    assert at.endswith("Z") and len(at) == 24
    assert ev == {
        "t": "presence",
        "device_id": a.device_id,
        "name": "PC",
        "online": True,
        "active": True,
        "chats": ["c1", "c2"],
        "attention": [ATT],
    }
    # nunca à conexão do próprio dispositivo, nem à sem a cap, nem a outro usuário
    await ca.no_event("presence")
    await cl.no_event("presence")
    await cz.no_event("presence")
    # o de b chega em a (e não em b)
    await cb.ack("presence.update", **upd(False, [], []))
    ev = await ca.event("presence")
    assert ev["device_id"] == b.device_id and ev["name"] == "Notebook" and ev["active"] is False
    assert ev["chats"] == [] and ev["attention"] == [] and ev["online"] is True
    await cb.no_event("presence")
    await cl.no_event("presence")


async def test_name_follows_device_rename(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    r = await srv.http.patch(f"/api/v1/devices/{a.device_id}", json={"name": "PC de casa"}, headers=a.h)
    assert r.status_code == 200
    await ca.ack("presence.update", **upd())
    assert (await cb.event("presence"))["name"] == "PC de casa"


async def test_unchanged_state_sends_nothing(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    first = await cb.event("presence")
    # igual (mesmo com campos extras no frame e no item) → ack e nenhum evento
    extra_att = {**ATT, "extra": 1}
    await ca.ack("presence.update", **upd(True, ["c1"], [extra_att]), outro="x")
    await cb.no_event("presence")
    # qualquer campo diferente é mudança
    for kw in (
        upd(False, ["c1"], [ATT]),
        upd(False, ["c1", "c2"], [ATT]),
        upd(False, ["c1", "c2"], [ATT, {**ATT, "kind": "retry", "request_id": "r2"}]),
        upd(False, ["c1", "c2"], []),
    ):
        await ca.ack("presence.update", **kw)
        ev = await cb.event("presence")
        assert (ev["active"], ev["chats"], len(ev["attention"])) == (kw["active"], kw["chats"], len(kw["attention"]))
    # o `at` do estado guardado é o da última mudança, não o da última requisição
    await asyncio.sleep(0.02)
    await ca.ack("presence.update", **kw)
    await cb.no_event("presence")
    c3 = await srv.login(EMAIL, name="Novo")
    _, w = await srv.ws(c3, caps=CAPS)
    assert w["presence"][0]["at"] == ev["at"] and ev["at"] > first["at"]


async def test_boundaries_accepted(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    ident = "x" * 64
    atts = [
        {"chat_id": ident, "kind": ["approval", "question", "retry"][i % 3], "request_id": f"r{i}"} for i in range(32)
    ]
    await ca.ack("presence.update", **upd(True, [ident] + [f"c{i}" for i in range(7)], atts))
    ev = await cb.event("presence")
    assert len(ev["chats"]) == 8 and ev["attention"] == atts
    await ca.ack("presence.update", **upd(True, [], [{"chat_id": "c", "kind": "question", "request_id": ident}]))
    assert (await cb.event("presence"))["attention"][0]["request_id"] == ident


async def test_invalid_updates_keep_previous_state(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    good = await cb.event("presence")
    long_id = "x" * 65
    ok = upd()
    bad: list[dict[str, Any]] = [
        {"chats": ["c1"], "attention": []},  # sem active
        {**ok, "active": "sim"},
        {**ok, "active": 1},
        {**ok, "active": None},
        {"active": True, "attention": []},  # sem chats
        {**ok, "chats": "c1"},
        {**ok, "chats": {"c1": 1}},
        {**ok, "chats": [f"c{i}" for i in range(9)]},  # acima do teto
        {**ok, "chats": [""]},
        {**ok, "chats": [7]},
        {**ok, "chats": [None]},
        {**ok, "chats": ["c1", long_id]},
        {"active": True, "chats": []},  # sem attention
        {**ok, "attention": ATT},
        {**ok, "attention": [ATT] * 33},  # acima do teto
        {**ok, "attention": ["approval"]},
        {**ok, "attention": [{**ATT, "kind": "other"}]},
        {**ok, "attention": [{**ATT, "kind": "Approval"}]},
        {**ok, "attention": [{**ATT, "kind": None}]},
        {**ok, "attention": [{"chat_id": "c1", "kind": "retry"}]},  # sem request_id
        {**ok, "attention": [{"kind": "retry", "request_id": "r"}]},  # sem chat_id
        {**ok, "attention": [{**ATT, "chat_id": ""}]},
        {**ok, "attention": [{**ATT, "chat_id": long_id}]},
        {**ok, "attention": [{**ATT, "request_id": ""}]},
        {**ok, "attention": [{**ATT, "request_id": long_id}]},
        {**ok, "attention": [{**ATT, "request_id": 5}]},
        {**ok, "attention": [ATT, {**ATT, "kind": "x"}]},  # um item ruim estraga o frame todo
    ]
    for fields in bad:
        e = await ca.err("presence.update", **fields)
        assert e["code"] == "invalid_request", fields
    # nenhum evento e o estado de antes continua (o welcome de um aparelho novo mostra o mesmo)
    await cb.no_event("presence")
    new = await srv.login(EMAIL, name="Novo")
    _, w = await srv.ws(new, caps=CAPS)
    by = {p["device_id"]: p for p in w["presence"]}
    assert by[a.device_id] == {k: v for k, v in good.items() if k != "t"}
    # e o mesmo estado, reenviado depois dos erros, continua sem mudança
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    await cb.no_event("presence")


async def test_update_requires_cap(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    e = await cl.err("presence.update", **upd())
    assert e["code"] == "invalid_request" and e["details"] == {"reason": "caps_required", "cap": "presence"}
    # nada guardado nem repassado
    await cb.no_event("presence")
    await ca.no_event("presence")
    # sem id não é requisição (como as demais)
    await ca.send({"t": "presence.update", **upd()})
    assert (await ca.event("error"))["details"]["reason"] == "missing_id"
    await cb.no_event("presence")


async def test_rate_limit_per_connection(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    for i in range(60):
        await ca.ack("presence.update", **upd(True, [f"c{i}"]))
    e = await ca.err("presence.update", **upd(True, ["depois"]))
    assert e["code"] == "rate_limited" and 1 <= e["details"]["retry_after"] <= 60
    # frame inválido, com o limite estourado, também conta (rate_limited e não invalid_request)
    assert (await ca.err("presence.update", active="x"))["code"] == "rate_limited"
    # o estado de antes do limite continua (nenhum evento do "depois")
    chats = [ev["chats"] async for ev in _drain(cb, 60)]
    assert chats[-1] == ["c59"] and ["depois"] not in chats
    # o limite é por conexão: o outro aparelho segue livre, e o primeiro continua mandando ping/outras requisições
    await cb.ack("presence.update", **upd())
    assert (await ca.event("presence"))["device_id"] == b.device_id
    assert (await ca.req("ping"))["t"] == "pong"
    new = await srv.login(EMAIL, name="Novo")
    _, w = await srv.ws(new, caps=CAPS)
    assert {p["device_id"]: p["chats"] for p in w["presence"]}[a.device_id] == ["c59"]


async def _drain(c: Any, n: int):
    for _ in range(n):
        yield await c.event("presence")


async def test_rate_window_is_per_connection_and_resets_on_reconnect(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    for i in range(60):
        await ca.ack("presence.update", **upd(i % 2 == 0))
    assert (await ca.err("presence.update", **upd()))["code"] == "rate_limited"
    await ca.close()
    ca2, _ = await srv.ws(a, caps=CAPS)
    await ca2.ack("presence.update", **upd())


async def test_drop_sends_offline_and_forgets(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    await cb.event("presence")
    await ca.close()
    ev = await cb.event("presence")
    at = ev.pop("at")
    assert at.endswith("Z") and ev == {"t": "presence", **gone(a.device_id, "PC")}
    await cl.no_event("presence")
    # esquecido: a lista de um aparelho novo não traz o dispositivo caído
    new = await srv.login(EMAIL, name="Novo")
    _, w = await srv.ws(new, caps=CAPS)
    assert w["presence"] == []
    # volta e manda de novo → online outra vez
    ca2, w2 = await srv.ws(a, caps=CAPS)
    assert w2["presence"] == []
    await ca2.ack("presence.update", **upd(False, [], []))
    ev = await cb.event("presence")
    assert ev["online"] is True and ev["active"] is False


async def test_drop_without_presence_sends_nothing(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    await ca.close()  # nunca mandou presence.update
    await cl.close()
    await cb.no_event("presence", timeout=0.5)


async def test_logout_and_revocation_send_offline(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    d = await srv.login(EMAIL, name="Quarto")
    cd, _ = await srv.ws(d, caps=CAPS)
    await ca.ack("presence.update", **upd())
    await cb.ack("presence.update", **upd(True, ["c9"]))
    for c in (ca, cb, cd):
        c.drain()
    # logout de a (a conexão cai com 4403): b e d recebem o offline; a legada não recebe nada
    assert (await srv.http.post("/api/v1/auth/logout", headers=a.h)).status_code == 204
    assert await ca.wait_closed() == 4403
    for c in (cb, cd):
        ev = await c.event("presence", pred=lambda m: not m["online"])
        assert ev["device_id"] == a.device_id and ev["name"] == "PC" and ev["chats"] == [] and ev["attention"] == []
    # revogação de b por outro dispositivo
    assert (await srv.http.delete(f"/api/v1/devices/{b.device_id}", headers=leg.h)).status_code == 204
    assert await cb.wait_closed() == 4403
    ev = await cd.event("presence", pred=lambda m: m["device_id"] == b.device_id and not m["online"])
    assert ev["active"] is False and ev["name"] == "Notebook"
    await cl.no_event("presence")
    # e o estado dos dois foi esquecido
    _, w = await srv.ws(leg, caps=CAPS)
    assert w["presence"] == []


async def test_superseded_does_not_send_offline(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    first = await cb.event("presence")
    ca2, _ = await srv.ws(a, caps=CAPS)
    assert await ca.wait_closed() == 4409
    await cb.no_event("presence", timeout=0.6)
    # a nova conexão reenvia o estado e passa a valer; a antiga (fechada) não conta mais
    await ca2.ack("presence.update", **upd(True, ["c1"], [ATT]))
    again = await cb.event("presence")
    assert again["online"] is True and again["chats"] == ["c1"] and again["at"] >= first["at"]
    await ca2.close()
    ev = await cb.event("presence")
    assert ev["online"] is False and ev["device_id"] == a.device_id
    await cb.no_event("presence", timeout=0.4)


async def test_late_disconnect_of_replaced_connection_sends_nothing(srv):
    """Corrida: a saída da conexão antiga só é tratada depois de o dispositivo já ter reconectado. A guarda do
    registro não manda `online: false` (a nova reenvia o estado), mas esquece o estado da antiga."""
    a, b, leg, ca, cb, cl = await trio(srv)
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    await cb.event("presence")
    old = srv.ctx.hub.get(uuid.UUID(a.device_id))
    assert old is not None and old.presence is not None
    ca2, _ = await srv.ws(a, caps=CAPS)
    await ca.wait_closed()
    assert srv.ctx.hub.get(uuid.UUID(a.device_id)) is not old
    srv.ctx.coordinator.presence.on_disconnect(old)
    await cb.no_event("presence", timeout=0.4)
    assert old.presence is None
    # sem a nova conexão no hub, a mesma chamada manda o offline
    await ca2.ack("presence.update", **upd(True, ["c2"]))
    await cb.event("presence")
    cur = srv.ctx.hub.get(uuid.UUID(a.device_id))
    srv.ctx.hub.unregister(cur)
    srv.ctx.coordinator.presence.on_disconnect(cur)
    ev = await cb.event("presence")
    assert ev["online"] is False and ev["device_id"] == a.device_id


async def test_welcome_lists_other_devices_with_state(srv):
    a, b, leg, ca, cb, cl = await trio(srv)
    z = await srv.signup("outro@example.com")
    cz, _ = await srv.ws(z, caps=CAPS)
    await cz.ack("presence.update", **upd(True, ["zz"]))
    await ca.ack("presence.update", **upd(True, ["c1"], [ATT]))
    ev_a = await cb.event("presence")
    # b conectado, mas sem ter mandado nada (app antigo ou ainda no começo): não aparece
    new = await srv.login(EMAIL, name="Novo")
    cn, w = await srv.ws(new, caps=CAPS)
    assert w["presence"] == [{k: v for k, v in ev_a.items() if k != "t"}]
    assert w["presence"][0]["device_id"] == a.device_id and w["presence"][0]["name"] == "PC"
    # b manda: aparece para o próximo, em ordem de device_id, sem o próprio aparelho
    await cb.ack("presence.update", **upd(False, [], []))
    await cn.event("presence", pred=lambda m: m["device_id"] == b.device_id)
    await cn.ack("presence.update", **upd(True, ["n1"]))
    _, w = await srv.ws(leg, caps=CAPS)  # o legado reconecta, agora com a cap (substitui a conexão antiga)
    ids = [p["device_id"] for p in w["presence"]]
    assert ids == sorted([a.device_id, b.device_id, new.device_id])
    by = {p["device_id"]: p for p in w["presence"]}
    assert by[b.device_id]["active"] is False and by[b.device_id]["name"] == "Notebook"
    assert by[new.device_id]["chats"] == ["n1"] and by[new.device_id]["name"] == "Novo"
    assert all(p["online"] is True for p in w["presence"])
    # a conexão que se reconecta não vê a si mesma (a antiga é substituída, sem estado herdado)
    _, w = await srv.ws(a, caps=CAPS)
    assert a.device_id not in {p["device_id"] for p in w["presence"]}
    # sem a cap, nada de lista
    _, w = await srv.ws(leg)
    assert "presence" not in w


@pytest.mark.parametrize("bad", [None, "presence", {"presence": True}, [1, None, ["presence"]]])
async def test_malformed_caps_are_ignored(srv, bad):
    a = await srv.signup()
    _, w = await srv.ws(a, caps=bad)
    assert w["caps"] == [] and "presence" not in w
