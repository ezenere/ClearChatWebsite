"""`GET /records` em ordem decrescente (`order=desc&before=`, protocolo 1.22.0, §6.7): mesmas linhas da
ordem crescente ao contrário, tombstones fora, `before` nas bordas, `next`, orçamento de página, filtros e
as combinações inválidas."""

from __future__ import annotations

from typing import Any

import pytest
from conftest import chat, env, item, msg
from test_sync_limits import capture_sql, payload_queries

from clearchat_server.sync import records


async def _get(srv: Any, s: Any, **params: Any) -> dict[str, Any]:
    r = await srv.http.get("/api/v1/records", params=params, headers=s.h)
    assert r.status_code == 200, r.text
    return r.json()


async def _all_asc(srv: Any, s: Any, **params: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    after = 0
    while True:
        r = await _get(srv, s, after=after, limit=4, **params)
        assert "order" not in r
        out += r["records"]
        after = r["next"]
        if not r["has_more"]:
            return out


async def _all_desc(srv: Any, s: Any, limit: int, **params: Any) -> tuple[list[dict[str, Any]], int]:
    """Páginas decrescentes até `has_more=false`; confere `next`/`order`/`head` de cada uma."""
    out: list[dict[str, Any]] = []
    before: int | None = None
    pages = 0
    while True:
        q = dict(params, order="desc", limit=limit)
        if before is not None:
            q["before"] = before
        r = await _get(srv, s, **q)
        pages += 1
        assert r["order"] == "desc" and isinstance(r["head"], int)
        assert len(r["records"]) <= limit
        seqs = [c["seq"] for c in r["records"]]
        assert seqs == sorted(seqs, reverse=True) and len(set(seqs)) == len(seqs)
        if before is not None:
            assert all(x < before for x in seqs)
        if r["records"]:
            assert r["next"] == seqs[-1]  # menor seq devolvido
        out += r["records"]
        if not r["has_more"]:
            return out, pages
        before = r["next"]


async def _seed(srv: Any, s: Any) -> None:
    """c1 com sessão e 10 mensagens (uma editada, uma apagada), c2 com 3 mensagens e 2 providers no meio."""
    r = await srv.push(
        s,
        [chat("c1"), item("session", "s1", "c1"), *[msg(f"m{i}", "c1") for i in range(10)]],
        chat_bases={"c1": 0},
    )
    assert r.status_code == 200, r.text
    assert (await srv.push(s, [item("provider", "p1"), item("provider", "p2")])).status_code == 200
    r = await srv.push(s, [chat("c2"), *[msg(f"x{i}", "c2") for i in range(3)]], chat_bases={"c2": 0})
    assert r.status_code == 200, r.text
    # edição (m3 vai para o fim) e exclusão (m5 vira tombstone) — mesmo dispositivo, base velha é aceita
    r = await srv.push(
        s, [msg("m3", "c1", base_rev=1), msg("m5", "c1", base_rev=1, deleted=True)], chat_bases={"c1": 0}
    )
    assert r.status_code == 200, r.text


async def test_desc_pages_are_asc_reversed(srv):
    s = await srv.signup()
    await _seed(srv, s)
    for params in ({"type": "message", "scope": "c1"}, {"scope": "c1"}, {"type": "message"}, {}):
        asc = await _all_asc(srv, s, **params)
        assert asc, params
        for limit in (1, 3, 1000):
            desc, pages = await _all_desc(srv, s, limit, **params)
            assert [(c["type"], c["id"], c["seq"]) for c in desc] == [
                (c["type"], c["id"], c["seq"]) for c in reversed(asc)
            ], (params, limit)
            assert pages == -(-len(asc) // limit), (params, limit, pages)  # ceil: a última página não sobra vazia
    # o conteúdo de c1: m3 (editada) é a mais nova; m5 (apagada) não aparece; sem mensagens de c2
    desc, _ = await _all_desc(srv, s, 3, type="message", scope="c1")
    ids = [c["id"] for c in desc]
    assert ids == ["m3", "m9", "m8", "m7", "m6", "m4", "m2", "m1", "m0"]
    assert all(not c["deleted"] and "env" in c and c["scope"] == "c1" for c in desc)


async def test_desc_without_tombstones_and_head(srv):
    s = await srv.signup()
    await _seed(srv, s)
    head = (await srv.http.get("/api/v1/sync/changes?since=0&payload=0", headers=s.h)).json()["head"]
    r = await _get(srv, s, order="desc", type="message", scope="c1")
    assert r["head"] == head and not r["has_more"]
    assert "m5" not in [c["id"] for c in r["records"]]
    # o tombstone de m5 tem o maior seq de c1 junto com m3; ele não ocupa lugar na página
    r = await _get(srv, s, order="desc", type="message", scope="c1", limit=1)
    assert [c["id"] for c in r["records"]] == ["m3"] and r["has_more"]


async def test_desc_before_edges_and_next(srv):
    s = await srv.signup()
    await _seed(srv, s)
    full = (await _get(srv, s, order="desc", type="message", scope="c1"))["records"]
    seqs = [c["seq"] for c in full]
    top, bottom = seqs[0], seqs[-1]
    # before acima de tudo = sem teto
    r = await _get(srv, s, order="desc", type="message", scope="c1", before=top + 1000)
    assert [c["seq"] for c in r["records"]] == seqs
    # before = maior seq: exclusivo (seq < before)
    r = await _get(srv, s, order="desc", type="message", scope="c1", before=top)
    assert [c["seq"] for c in r["records"]] == seqs[1:]
    # página cheia: next = menor seq devolvido, has_more
    r = await _get(srv, s, order="desc", type="message", scope="c1", before=top, limit=2)
    assert [c["seq"] for c in r["records"]] == seqs[1:3] and r["next"] == seqs[2] and r["has_more"]
    # before = menor seq: vazio, next = before
    r = await _get(srv, s, order="desc", type="message", scope="c1", before=bottom)
    assert r["records"] == [] and r["next"] == bottom and not r["has_more"] and r["order"] == "desc"
    # before = 0 e before = 1: nada abaixo
    for b in (0, 1):
        r = await _get(srv, s, order="desc", type="message", scope="c1", before=b)
        assert r["records"] == [] and r["next"] == b and not r["has_more"]
    # vazio sem before: next = 0
    r = await _get(srv, s, order="desc", type="message", scope="nochat")
    assert r == {"records": [], "next": 0, "has_more": False, "head": r["head"], "order": "desc"}
    assert r["head"] > 0
    # última página exata: has_more = false quando não sobra nada abaixo
    r = await _get(srv, s, order="desc", type="message", scope="c1", before=seqs[-2], limit=1)
    assert [c["seq"] for c in r["records"]] == [bottom] and not r["has_more"] and r["next"] == bottom


async def test_desc_filters_type_and_scope(srv):
    s = await srv.signup()
    await _seed(srv, s)
    r = await _get(srv, s, order="desc", type="session", scope="c1")
    assert [c["id"] for c in r["records"]] == ["s1"]
    r = await _get(srv, s, order="desc", type="chat")
    assert [c["id"] for c in r["records"]] == ["c2", "c1"]
    r = await _get(srv, s, order="desc", type="provider")
    assert [c["id"] for c in r["records"]] == ["p2", "p1"] and all(c["scope"] is None for c in r["records"])
    r = await _get(srv, s, order="desc", scope="c2")
    assert [(c["type"], c["id"]) for c in r["records"]] == [
        ("message", "x2"),
        ("message", "x1"),
        ("message", "x0"),
        ("chat", "c2"),
    ]
    r = await _get(srv, s, order="desc", type="message", scope="c2", payload="0")
    assert all(c.get("omitted") and "env" not in c for c in r["records"]) and len(r["records"]) == 3


async def test_desc_page_budget_with_payload(srv, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(records, "PAGE_BYTES", 250)
    s = await srv.signup()
    assert (await srv.push(s, [item("provider", f"p{i}", env=env(100)) for i in range(5)])).status_code == 200
    with capture_sql(srv) as seen:
        r = await _get(srv, s, order="desc", type="provider")
    # 100 + 100 cabe em 250; o terceiro passaria → para, has_more, next = menor seq devolvido
    assert [c["id"] for c in r["records"]] == ["p4", "p3"] and r["has_more"] and r["next"] == 4
    assert all("env" in c for c in r["records"])
    (_q, params), *rest = payload_queries(seen)
    assert not rest and sorted(params[2]) == ["p3", "p4"], params  # ciphertext só dos 2 da página
    r = await _get(srv, s, order="desc", type="provider", before=4)
    assert [c["id"] for c in r["records"]] == ["p2", "p1"] and r["has_more"] and r["next"] == 2
    r = await _get(srv, s, order="desc", type="provider", before=2)
    assert [c["id"] for c in r["records"]] == ["p0"] and not r["has_more"] and r["next"] == 1
    # sem payload o orçamento de bytes não vale
    r = await _get(srv, s, order="desc", type="provider", payload="0")
    assert len(r["records"]) == 5 and not r["has_more"]
    # registro maior que a página inteira: vem sozinho e com payload (o primeiro entra sempre)
    assert (await srv.push(s, [item("provider", "big", env=env(1000))])).status_code == 200
    r = await _get(srv, s, order="desc", type="provider")
    assert [c["id"] for c in r["records"]] == ["big"] and "env" in r["records"][0] and r["has_more"]
    assert r["next"] == 6
    r = await _get(srv, s, order="desc", type="provider", before=7)
    assert [c["id"] for c in r["records"]] == ["big"]


async def test_order_asc_explicit_keeps_old_shape(srv):
    s = await srv.signup()
    await _seed(srv, s)
    old = await _get(srv, s, type="message", scope="c1", limit=4)
    explicit = await _get(srv, s, type="message", scope="c1", limit=4, order="asc")
    assert old == explicit and "order" not in explicit and set(explicit) == {"records", "next", "has_more", "head"}
    r = await _get(srv, s, type="message", scope="c1", order="asc", after=old["next"], limit=4)
    assert "order" not in r and all(c["seq"] > old["next"] for c in r["records"])


async def test_desc_invalid_combinations(srv):
    s = await srv.signup()
    await _seed(srv, s)
    cases = [
        ({"before": 5}, "before"),  # before sem order=desc
        ({"order": "asc", "before": 5}, "before"),
        ({"order": "desc", "after": 3}, "after"),  # after junto com order=desc
        ({"order": "desc", "after": 0}, "after"),
        ({"order": "desc", "after": 0, "before": 5}, "after"),
        ({"order": "DESC"}, "order"),  # fora de asc/desc
        ({"order": "random"}, "order"),
        ({"order": ""}, "order"),
    ]
    for params, field in cases:
        r = await srv.http.get("/api/v1/records", params=params, headers=s.h)
        assert r.status_code == 400, (params, r.text)
        e = r.json()["error"]
        assert e["code"] == "invalid_request" and e["details"]["field"] == field, (params, e)
    for params in ({"order": "desc", "before": -1}, {"order": "desc", "limit": 0}):
        r = await srv.http.get("/api/v1/records", params=params, headers=s.h)
        assert r.status_code == 400 and r.json()["error"]["code"] == "invalid_request", (params, r.text)
