import asyncio
from collections.abc import Iterator, MutableMapping
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import main

FACE, PHONE = URLS = ("/api/v1/face", "/api/v1/phone")
PICTURES = Path(__file__).parent


@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    with TestClient(main.app) as client:
        yield client


def encode(picture: Image.Image, kind: str = "JPEG") -> bytes:
    buffer = BytesIO()
    picture.convert("RGB").save(buffer, kind)
    return buffer.getvalue()


def test_measures_a_face(client: TestClient) -> None:
    face = client.post(FACE, content=(PICTURES / "driver.jpg").read_bytes()).json()["face"]
    assert face["eyes_closed"] < 0.5
    assert face["mouth_open"] < 0.5
    assert len(face["points"]) == 478
    assert all(len(point) == 3 for point in face["points"])


def test_finds_a_phone(client: TestClient) -> None:
    phone = client.post(PHONE, content=(PICTURES / "phone.jpg").read_bytes()).json()["phone"]
    assert phone["score"] >= 0.3
    left, top, width, height = phone["box"]
    assert 0 <= left < left + width <= 1
    assert 0 <= top < top + height <= 1


def test_empty_road(client: TestClient) -> None:
    empty = encode(Image.new("RGB", (640, 480), "gray"))
    assert client.post(FACE, content=empty).json() == {"face": None}
    assert client.post(PHONE, content=empty).json() == {"phone": None}


SMALL = Image.new("RGB", (64, 64))


@pytest.mark.parametrize("url", URLS)
@pytest.mark.parametrize(
    ("body", "status"),
    [
        (b"", 422),
        (b"not a picture", 422),
        (encode(SMALL, "PNG"), 422),
        (encode(Image.effect_noise((640, 480), 50))[:5000], 422),
        (encode(SMALL) + b"\xff\xda" * main.MAX_SCANS, 422),
        (b"x" * (main.MAX_BYTES + 1), 413),
        (encode(Image.new("RGB", (main.MAX_SIDE + 1, 10))), 413),
        # A small file whose header claims 65,000 x 65,000 pixels.
        (encode(SMALL).replace(b"\x08\x00\x40\x00\x40", b"\x08\xfd\xe8\xfd\xe8"), 413),
    ],
    ids=["empty", "text", "png", "cut off", "too many scans", "too many bytes", "too wide", "bomb"],
)
def test_bad_pictures_are_refused(client: TestClient, url: str, body: bytes, status: int) -> None:
    assert client.post(url, content=body).status_code == status


def test_busy_server_says_so(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main, "MAX_WAIT_SECONDS", 0)
    with main.app.state.face.lock:
        response = client.post(FACE, content=encode(SMALL))
        # Looking for a phone never holds up watching the eyes, or the other way round.
        assert client.post(PHONE, content=encode(SMALL)).status_code == 200
    assert response.status_code == 503
    assert response.headers["retry-after"] == "1"


def test_dropped_upload_is_not_an_error(client: TestClient) -> None:
    async def receive() -> dict[str, str]:
        return {"type": "http.disconnect"}

    sent: list[MutableMapping[str, Any]] = []

    async def send(message: MutableMapping[str, Any]) -> None:
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": FACE, "headers": [], "query_string": b""}
    asyncio.run(main.app(scope, receive, send))
    assert sent[0]["status"] == 400


def test_page_and_health(client: TestClient) -> None:
    page = client.get("/")
    assert "Cognivue" in page.text
    assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
    assert client.get("/healthz").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 404
