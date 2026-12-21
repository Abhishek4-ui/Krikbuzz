import asyncio
from typing import Dict

_match_locks: Dict[str, asyncio.Lock] = {}


def get_match_lock(match_id: str) -> asyncio.Lock:
    """Shared per-match asyncio.Lock to serialize simulator deliveries and over-lock prediction checks."""
    lock = _match_locks.get(match_id)
    if lock is None:
        lock = asyncio.Lock()
        _match_locks[match_id] = lock
    return lock
