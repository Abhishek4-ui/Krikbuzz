import { useEffect, useRef, useState } from 'react';
import { WS_BASE_URL } from '../services/api';
import type {
  BallEvent,
  ChatMessage,
  ConnectionStatus,
  InningsSummary,
  LeaderboardEntry,
} from '../types';

interface UseMatchWebSocketOptions {
  matchId: string;
  initialSince?: number;
  onBall?: (ball: BallEvent) => void;
  onCommentary?: (payload: { seq: number; commentary: string; source: string }) => void;
  onChat?: (message: ChatMessage) => void;
  onLeaderboard?: (entries: LeaderboardEntry[]) => void;
  onInningsSummary?: (summary: InningsSummary) => void;
  onMatchStatus?: (statusEvent: Record<string, unknown>) => void;
}

const SEQ_STORAGE_PREFIX = 'krikbuzz_last_seq_';

export function useMatchWebSocket({
  matchId,
  initialSince = 0,
  onBall,
  onCommentary,
  onChat,
  onLeaderboard,
  onInningsSummary,
  onMatchStatus,
}: UseMatchWebSocketOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('reconnecting');
  const [lastSeq, setLastSeq] = useState<number>(() => {
    const saved = Number(sessionStorage.getItem(`${SEQ_STORAGE_PREFIX}${matchId}`) || '0');
    return Math.max(initialSince, Number.isFinite(saved) ? saved : 0);
  });

  const lastSeqRef = useRef<number>(lastSeq);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef({
    onBall,
    onCommentary,
    onChat,
    onLeaderboard,
    onInningsSummary,
    onMatchStatus,
  });

  callbacksRef.current = {
    onBall,
    onCommentary,
    onChat,
    onLeaderboard,
    onInningsSummary,
    onMatchStatus,
  };

  useEffect(() => {
    if (initialSince > lastSeqRef.current) {
      lastSeqRef.current = initialSince;
      setLastSeq(initialSince);
    }
  }, [initialSince]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      setStatus(attempt === 0 ? 'reconnecting' : 'reconnecting');

      const sinceParam = lastSeqRef.current;
      const url = `${WS_BASE_URL}?matchId=${encodeURIComponent(matchId)}&since=${sinceParam}`;

      try {
        ws = new WebSocket(url);
      } catch {
        setStatus('offline');
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (unmounted) return;
        attempt = 0;
        setStatus('connected');
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        try {
          const data = JSON.parse(event.data);
          if (!data || typeof data !== 'object') return;

          if (data.type === 'ping') {
            ws?.send(JSON.stringify({ type: 'pong' }));
            return;
          }

          if (data.type === 'ball') {
            const seq = Number(data.seq);
            if (!Number.isFinite(seq) || seenSeqsRef.current.has(seq)) {
              return;
            }
            seenSeqsRef.current.add(seq);
            if (seq > lastSeqRef.current) {
              lastSeqRef.current = seq;
              setLastSeq(seq);
              sessionStorage.setItem(`${SEQ_STORAGE_PREFIX}${matchId}`, String(seq));
            }
            callbacksRef.current.onBall?.(data as BallEvent);
          } else if (data.type === 'commentary') {
            callbacksRef.current.onCommentary?.({
              seq: Number(data.seq),
              commentary: String(data.commentary || ''),
              source: String(data.source || 'fallback'),
            });
          } else if (data.type === 'chat' && data.message) {
            callbacksRef.current.onChat?.(data.message as ChatMessage);
          } else if (data.type === 'leaderboard' && Array.isArray(data.entries)) {
            callbacksRef.current.onLeaderboard?.(data.entries as LeaderboardEntry[]);
          } else if (data.type === 'innings_summary') {
            callbacksRef.current.onInningsSummary?.(data as InningsSummary);
          } else if (data.type === 'match_status') {
            callbacksRef.current.onMatchStatus?.(data);
          }
        } catch {
          // Ignore malformed JSON frames
        }
      };

      ws.onerror = () => {
        if (!unmounted) {
          setStatus('offline');
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setStatus('reconnecting');
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (unmounted) return;
      attempt += 1;
      const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 15000);
      reconnectTimer = window.setTimeout(connect, delayMs);
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      } else if (ws) {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [matchId]);

  return { status, lastSeq };
}
