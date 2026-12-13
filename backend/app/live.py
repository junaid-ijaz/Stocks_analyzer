"""Tell open pages that something changed, so they update without being reloaded.

Each open page holds one server-sent events connection (see /api/market/stream in main.py)
with a queue here. This lives in the API process's memory: it assumes one process, as the
API runs now. With several, they would need a shared channel such as Redis.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

log = logging.getLogger(__name__)

QUEUE_SIZE = 50  # a page this far behind gets nothing more until it catches up; the next message has the full state anyway

_subscribers: set[asyncio.Queue[dict[str, Any]]] = set()


def subscribe() -> asyncio.Queue[dict[str, Any]]:
    queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(QUEUE_SIZE)
    _subscribers.add(queue)
    return queue


def unsubscribe(queue: asyncio.Queue[dict[str, Any]]) -> None:
    _subscribers.discard(queue)


def publish(message: dict[str, Any]) -> None:
    for queue in _subscribers:
        try:
            queue.put_nowait(message)
        except asyncio.QueueFull:
            pass


def listening() -> int:
    return len(_subscribers)
