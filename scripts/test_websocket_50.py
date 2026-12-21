#!/usr/bin/env python3
"""
Krikbuzz Live — 50-Client Real-Time WebSocket Performance & Reconnect Replay Benchmark.

Tests:
1. Connects 50 simultaneous WebSocket clients to /ws?matchId=demo&since=<start_seq>.
2. Streams live deliveries for 60 seconds (configurable via --duration).
3. Measures true end-to-end broadcast latency using server commit timestamp `serverTsMs`.
4. Detects missing deliveries, duplicate deliveries, and out-of-order deliveries.
5. Disconnects 10 selected clients mid-stream for 7 seconds, then reconnects with
   their last received `seq` and verifies 100% missed-ball recovery + live continuation.
"""

import argparse
import asyncio
import json
import statistics
import sys
import time
from dataclasses import dataclass, field
from typing import Dict, List, Set

import httpx
import websockets


@dataclass
class ClientMetrics:
    client_id: int
    received_seqs: List[int] = field(default_factory=list)
    seen_seqs: Set[int] = field(default_factory=set)
    duplicates: int = 0
    out_of_order: int = 0
    latencies_ms: List[float] = field(default_factory=list)
    reconnected: bool = False
    reconnect_recovered: bool = False
    errors: List[str] = field(default_factory=list)


def percentile(values: List[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    k = (len(ordered) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(ordered) - 1)
    if f == c:
        return ordered[f]
    return ordered[f] + (ordered[c] - ordered[f]) * (k - f)


async def run_client(
    client_id: int,
    ws_base: str,
    match_id: str,
    start_seq: int,
    duration_sec: float,
    will_reconnect: bool,
    reconnect_at_sec: float,
    downtime_sec: float,
    metrics: ClientMetrics,
    start_time: float,
) -> None:
    since = start_seq
    did_disconnect = False

    while True:
        elapsed = time.monotonic() - start_time
        if elapsed >= duration_sec:
            break

        url = f"{ws_base}?matchId={match_id}&since={since}"
        try:
            async with websockets.connect(url, open_timeout=10, ping_interval=None) as ws:
                if did_disconnect:
                    metrics.reconnected = True
                    pre_reconnect_seq = since

                while True:
                    elapsed = time.monotonic() - start_time
                    if elapsed >= duration_sec:
                        return

                    # Trigger intentional mid-test disconnect for selected clients
                    if will_reconnect and not did_disconnect and elapsed >= reconnect_at_sec:
                        did_disconnect = True
                        break

                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=1.0)
                    except asyncio.TimeoutError:
                        continue

                    recv_ms = time.time() * 1000.0
                    msg = json.loads(raw)
                    mtype = msg.get("type")

                    if mtype == "ping":
                        await ws.send(json.dumps({"type": "pong"}))
                        continue

                    if mtype != "ball":
                        continue

                    seq = int(msg["seq"])
                    if seq in metrics.seen_seqs:
                        metrics.duplicates += 1
                        continue

                    if metrics.received_seqs and seq <= metrics.received_seqs[-1]:
                        metrics.out_of_order += 1

                    metrics.seen_seqs.add(seq)
                    metrics.received_seqs.append(seq)
                    since = max(since, seq)

                    if did_disconnect and seq > pre_reconnect_seq:
                        metrics.reconnect_recovered = True

                    # Measure latency only for live (non-replayed) deliveries
                    if not msg.get("replayed") and "serverTsMs" in msg:
                        lat = max(0.0, recv_ms - float(msg["serverTsMs"]))
                        metrics.latencies_ms.append(lat)

        except Exception as exc:
            metrics.errors.append(f"t={time.monotonic()-start_time:.1f}s: {exc}")
            await asyncio.sleep(0.5)

        if did_disconnect and not metrics.reconnected:
            await asyncio.sleep(downtime_sec)


async def main() -> int:
    parser = argparse.ArgumentParser(description="50-Client WebSocket Benchmark for Krikbuzz Live")
    parser.add_argument("--api-url", default="http://127.0.0.1:8000", help="Backend HTTP base URL")
    parser.add_argument("--ws-url", default="ws://127.0.0.1:8000/ws", help="Backend WebSocket URL")
    parser.add_argument("--match-id", default="demo", help="Match ID")
    parser.add_argument("--clients", type=int, default=50, help="Number of concurrent clients")
    parser.add_argument("--duration", type=float, default=60.0, help="Test duration in seconds")
    parser.add_argument("--reconnect-count", type=int, default=10, help="Clients to disconnect & reconnect")
    args = parser.parse_args()

    async with httpx.AsyncClient(timeout=10) as client:
        h = await client.get(f"{args.api_url}/api/health")
        assert h.status_code == 200 and h.json() == {"status": "ok"}, f"Unhealthy backend: {h.text}"
        m = (await client.get(f"{args.api_url}/api/matches/{args.match_id}")).json()
        start_seq = int(m["current_sequence"])

    print(
        f"Starting {args.clients}-client WebSocket benchmark against {args.ws_url} "
        f"(matchId={args.match_id}, start_seq={start_seq}, duration={args.duration}s)..."
    )

    metrics_map: Dict[int, ClientMetrics] = {
        i: ClientMetrics(client_id=i) for i in range(args.clients)
    }
    start_time = time.monotonic()

    tasks = [
        asyncio.create_task(
            run_client(
                client_id=i,
                ws_base=args.ws_url,
                match_id=args.match_id,
                start_seq=start_seq,
                duration_sec=args.duration,
                will_reconnect=(i < args.reconnect_count),
                reconnect_at_sec=args.duration * 0.35,
                downtime_sec=7.0,
                metrics=metrics_map[i],
                start_time=start_time,
            )
        )
        for i in range(args.clients)
    ]

    await asyncio.gather(*tasks)
    total_elapsed = time.monotonic() - start_time

    # Fetch authoritative sequence list from MongoDB via REST API
    async with httpx.AsyncClient(timeout=10) as client:
        balls_resp = await client.get(f"{args.api_url}/api/matches/{args.match_id}/balls?since={start_seq}")
        authoritative_seqs = [int(b["seq"]) for b in balls_resp.json()["balls"]]

    all_latencies: List[float] = []
    total_received = 0
    total_duplicates = 0
    total_out_of_order = 0
    total_missing = 0
    connected_clients = 0
    reconnect_successes = 0

    for cid, m in metrics_map.items():
        if m.received_seqs:
            connected_clients += 1
        total_received += len(m.received_seqs)
        total_duplicates += m.duplicates
        total_out_of_order += m.out_of_order
        all_latencies.extend(m.latencies_ms)

        if m.received_seqs:
            # Check strict continuity from start_seq+1 through this client's last received seq
            expected_range = set(range(start_seq + 1, m.received_seqs[-1] + 1))
            missing = expected_range - m.seen_seqs
            total_missing += len(missing)

        if cid < args.reconnect_count and m.reconnected and m.reconnect_recovered:
            reconnect_successes += 1

    avg_lat = statistics.mean(all_latencies) if all_latencies else 0.0
    p50_lat = percentile(all_latencies, 50)
    p95_lat = percentile(all_latencies, 95)
    p99_lat = percentile(all_latencies, 99)
    max_lat = max(all_latencies) if all_latencies else 0.0
    reconnect_rate = (reconnect_successes / args.reconnect_count * 100.0) if args.reconnect_count > 0 else 100.0

    report = {
        "environment": args.ws_url,
        "duration_seconds": round(total_elapsed, 2),
        "total_connected_clients": connected_clients,
        "target_clients": args.clients,
        "start_seq": start_seq,
        "end_seq": authoritative_seqs[-1] if authoritative_seqs else start_seq,
        "total_deliveries_broadcast": len(authoritative_seqs),
        "total_deliveries_received_across_clients": total_received,
        "average_latency_ms": round(avg_lat, 2),
        "p50_latency_ms": round(p50_lat, 2),
        "p95_latency_ms": round(p95_lat, 2),
        "p99_latency_ms": round(p99_lat, 2),
        "max_latency_ms": round(max_lat, 2),
        "missing_deliveries": total_missing,
        "duplicate_deliveries": total_duplicates,
        "out_of_order_deliveries": total_out_of_order,
        "reconnect_tested": args.reconnect_count,
        "reconnect_succeeded": reconnect_successes,
        "reconnect_success_rate_pct": round(reconnect_rate, 1),
    }

    print("\n=== 50-CLIENT WEBSOCKET PERFORMANCE REPORT ===")
    print(json.dumps(report, indent=2))

    passed = (
        connected_clients == args.clients
        and len(authoritative_seqs) >= 15
        and total_missing == 0
        and total_duplicates == 0
        and total_out_of_order == 0
        and max_lat < 1000.0
        and reconnect_successes == args.reconnect_count
    )
    print(f"\nACCEPTANCE RESULT: {'PASS' if passed else 'FAIL'}")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
