"""Keeps the 3D model of a home: takes the upload, checks it, and hands it to signed-in screens."""

from __future__ import annotations

from http import HTTPStatus
import logging
from pathlib import Path
import re
import shutil
import struct
import time
from typing import Any
import uuid

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN, MAX_MODEL_BYTES

_LOGGER = logging.getLogger(__name__)
_ID = re.compile(r"^[0-9a-f]{32}$")
# An upload is only kept once the dashboard has been saved with it.
_UNSAVED_FOR = 6 * 3600


def folder(hass: HomeAssistant) -> Path:
    """Return where models live. It is inside the config folder, so backups include it."""
    return Path(hass.config.path(DOMAIN))


def _check(path: Path) -> str | None:
    """Say what is wrong with a file, if anything."""
    size = path.stat().st_size
    with path.open("rb") as file:
        head = file.read(12)
    if len(head) < 12 or head[:4] != b"glTF":
        return "not_glb"
    _, version, length = struct.unpack("<4sII", head)
    if version != 2:
        return "old_glb"
    return None if length <= size else "cut_short"


def tidy(hass: HomeAssistant, keep: str | None) -> None:
    """Delete models nothing uses any more."""
    base = folder(hass)
    if not base.is_dir():
        return
    for file in base.iterdir():
        old = time.time() - file.stat().st_mtime > _UNSAVED_FOR
        if file.suffix in (".glb", ".part") and file.stem != keep and old:
            file.unlink(missing_ok=True)


def forget(hass: HomeAssistant) -> None:
    """Delete every model."""
    shutil.rmtree(folder(hass), ignore_errors=True)


class ModelUploadView(HomeAssistantView):
    """Takes a new model, from admins only."""

    url = "/api/faraday/model"
    name = "api:faraday:model"

    async def post(self, request: web.Request) -> web.Response:
        """Save the file piece by piece, so a large one never fills the hub's memory."""
        if not request["hass_user"].is_admin:
            return self.json({"error": "admin"}, HTTPStatus.FORBIDDEN)
        if (request.content_length or 0) > MAX_MODEL_BYTES:
            return self.json({"error": "too_large"}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        hass: HomeAssistant = request.app["hass"]
        base, new = folder(hass), uuid.uuid4().hex
        part, size, problem = base / f"{new}.part", 0, None

        def start():
            base.mkdir(parents=True, exist_ok=True)
            return part.open("wb")

        try:
            file = await hass.async_add_executor_job(start)
            try:
                async for chunk in request.content.iter_chunked(1 << 18):
                    size += len(chunk)
                    if size > MAX_MODEL_BYTES:
                        problem = "too_large"
                        break
                    await hass.async_add_executor_job(file.write, chunk)
            finally:
                await hass.async_add_executor_job(file.close)
            problem = problem or await hass.async_add_executor_job(_check, part)
            if problem is None:
                await hass.async_add_executor_job(part.rename, base / f"{new}.glb")
        except OSError as err:
            _LOGGER.error("Could not save the 3D model: %s", err)
            return self.json({"error": "disk"}, HTTPStatus.INSUFFICIENT_STORAGE)
        finally:
            await hass.async_add_executor_job(lambda: part.unlink(missing_ok=True))
        if problem:
            return self.json({"error": problem}, HTTPStatus.BAD_REQUEST)
        return self.json({"id": new, "size": size})


class ModelView(HomeAssistantView):
    """Hands a model to anyone signed in."""

    url = "/api/faraday/model/{model_id}"
    name = "api:faraday:model:get"

    async def get(self, request: web.Request, model_id: str) -> web.StreamResponse:
        """Send the file."""
        path = folder(request.app["hass"]) / f"{model_id}.glb"
        if not _ID.match(model_id) or not await request.app[
            "hass"
        ].async_add_executor_job(path.is_file):
            return web.Response(status=HTTPStatus.NOT_FOUND)
        # Every upload gets a new address, so a screen only has to fetch it once.
        return web.FileResponse(
            path,
            headers={
                "Content-Type": "model/gltf-binary",
                "Cache-Control": "private, max-age=31536000, immutable",
            },
        )


def used(config: dict[str, Any]) -> str | None:
    """Return the model the saved settings use."""
    return ((config.get("view3d") or {}).get("model") or {}).get("id")
