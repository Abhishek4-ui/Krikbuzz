import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  Bot,
  FileSpreadsheet,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
} from 'lucide-react';
import { matchApi } from '../services/api';
import { useMatchWebSocket } from '../hooks/useMatchWebSocket';
import { LiveScoreboard } from '../components/scoreboard/LiveScoreboard';
import { ScorecardPanel } from '../components/scoreboard/ScorecardPanel';
import { MatchCharts } from '../components/scoreboard/MatchCharts';
import { CommentaryFeed } from '../components/commentary/CommentaryFeed';
import { PredictionPanel } from '../components/predictions/PredictionPanel';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { FanChatPanel } from '../components/chat/FanChatPanel';
import { AskMatchPanel } from '../components/ai/AskMatchPanel';
import { MatchCardSkeleton } from '../components/common/Skeleton';
import type { BallEvent, ChatMessage, InningsSummary, LeaderboardEntry, MatchSnapshot } from '../types';

type MatchTab =
  | 'live'
  | 'scorecard'
  | 'commentary'
  | 'predictions'
  | 'leaderboard'
  | 'chat'
  | 'ask';

const TABS: Array<{ id: MatchTab; label: string; icon: any }> = [
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'scorecard', label: 'Scorecard', icon: FileSpreadsheet },
  { id: 'commentary', label: 'Commentary', icon: Sparkles },
  { id: 'predictions', label: 'Predictions', icon: Target },
  { id: 'leaderboard', label: 'Leaderboard', icon: Award },
  { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Bot },
];

export function LiveMatchCentrePage() {
  const { id = 'demo' } = useParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState<MatchTab>('live');
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LeaderboardEntry[] | null>(null);
  const [latestSummary, setLatestSummary] = useState<InningsSummary | null>(null);
  const queryClient = useQueryClient();

  const {
    data: match,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['match', id],
    queryFn: async () => {
      const res = await matchApi.getMatch(id);
      try {
        localStorage.setItem(`krikbuzz_cached_match_${id}`, JSON.stringify(res));
      } catch {
        // ignore quota errors
      }
      return res;
    },
    initialData: () => {
      try {
        const raw = localStorage.getItem(`krikbuzz_cached_match_${id}`);
        return raw ? (JSON.parse(raw) as MatchSnapshot) : undefined;
      } catch {
        return undefined;
      }
    },
    initialDataUpdatedAt: 0,
    refetchInterval: 8000,
  });

  const { data: leaderboardData } = useQuery({
    queryKey: ['leaderboard', id],
    queryFn: () => matchApi.getLeaderboard(id),
    refetchInterval: 10000,
  });

  // Load initial balls & chat history
  useEffect(() => {
    let active = true;
    matchApi
      .getBalls(id, 0)
      .then((res) => {
        if (active) setBalls(res.balls.slice(-120));
      })
      .catch(() => {});
    matchApi
      .getChatHistory(id)
      .then((res) => {
        if (active) setChatMessages(res.messages);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (match?.innings_summaries?.length) {
      setLatestSummary(match.innings_summaries[0]);
    }
  }, [match?.innings_summaries]);

  const handleBall = useCallback(
    (ball: BallEvent) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [...prev, ball].slice(-150);
      });
      // Instant optimistic scoreboard update (<10ms) without waiting for HTTP round-trip
      queryClient.setQueryData<MatchSnapshot | undefined>(['match', id], (old) => {
        if (!old || ball.seq <= old.current_sequence) return old;
        const [ovWhole, ovRem] = String(ball.overs || '0.0').split('.').map(Number);
        const legalBalls = (Number.isFinite(ovWhole) ? ovWhole : 0) * 6 + (Number.isFinite(ovRem) ? ovRem : 0);
        const runRate = legalBalls > 0 ? Number(((ball.score / (legalBalls / 6))).toFixed(2)) : 0;
        return {
          ...old,
          score: ball.score,
          wickets: ball.wickets,
          overs: ball.overs,
          legal_balls: legalBalls,
          run_rate: runRate,
          current_sequence: ball.seq,
          current_innings: ball.innings,
          upcoming_prediction_over: Math.max(old.upcoming_prediction_over, ball.over + 1),
        };
      });
      // Background sync full scorecard on wickets, over completion, or every 3rd ball
      if (ball.isWicket || ball.overs.endsWith('.0') || ball.seq % 3 === 0) {
        queryClient.invalidateQueries({ queryKey: ['match', id] });
        queryClient.invalidateQueries({ queryKey: ['my-predictions', id] });
      }
    },
    [id, queryClient]
  );

  const handleCommentary = useCallback(
    (payload: { seq: number; commentary: string; source: string }) => {
      setBalls((prev) =>
        prev.map((b) =>
          b.seq === payload.seq
            ? { ...b, commentary: payload.commentary, commentarySource: payload.source }
            : b
        )
      );
    },
    []
  );

  const handleChat = useCallback((msg: ChatMessage) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg].slice(-100);
    });
  }, []);

  const handleLeaderboard = useCallback((entries: LeaderboardEntry[]) => {
    setLiveLeaderboard(entries);
  }, []);

  const handleInningsSummary = useCallback((summary: InningsSummary) => {
    setLatestSummary(summary);
  }, []);

  const { status: wsStatus } = useMatchWebSocket({
    matchId: id,
    onBall: handleBall,
    onCommentary: handleCommentary,
    onChat: handleChat,
    onLeaderboard: handleLeaderboard,
    onInningsSummary: handleInningsSummary,
  });

  // Fallback live ball sync when WebSocket is unavailable on restrictive networks
  useEffect(() => {
    if (wsStatus === 'connected') return;
    const timer = window.setInterval(() => {
      const lastSeq = balls.length > 0 ? balls[balls.length - 1].seq : 0;
      matchApi
        .getBalls(id, lastSeq)
        .then((res) => {
          if (res.balls.length > 0) {
            res.balls.forEach(handleBall);
          }
        })
        .catch(() => {});
    }, 2500);
    return () => window.clearInterval(timer);
  }, [wsStatus, id, balls, handleBall]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <MatchCardSkeleton />
        <MatchCardSkeleton />
      </div>
    );
  }

  if (isError || !match) {
    return (
      <div className="card p-10 text-center">
        <h2 className="text-lg font-bold">Match unavailable</h2>
        <p className="mt-1 text-sm text-slate-500">
          Could not load match &ldquo;{id}&rdquo;.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <button type="button" onClick={() => refetch()} className="btn-primary">
            Retry
          </button>
          <Link to="/matches" className="btn-secondary">
            All Matches
          </Link>
        </div>
      </div>
    );
  }

  const currentScorecard =
    match.scorecards[match.scorecards.length - 1] || null;
  const lastSix =
    balls.length > 0
      ? balls.filter((b) => b.innings === match.current_innings).slice(-6)
      : match.last_six;
  const leaderboardEntries = liveLeaderboard || leaderboardData?.entries || [];

  return (
    <div className="space-y-6">
      <LiveScoreboard
        match={match}
        wsStatus={wsStatus}
        lastSix={lastSix}
        latestSummary={latestSummary}
      />

      {/* Scrollable Match Tabs */}
      <div
        role="tablist"
        aria-label="Match sections"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-navy-800 dark:bg-navy-900"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const selected = activeTab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={selected}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                selected
                  ? 'bg-pitch-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}

        <Link
          to={`/match/${id}/scorecard`}
          className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-pitch-600 hover:bg-pitch-500/10 lg:inline-flex dark:text-pitch-400"
        >
          <BarChart3 className="h-4 w-4" />
          Full Analytics
        </Link>
      </div>

      {/* Desktop 2-column layout (Main Content + Sidebar); Mobile stacks naturally */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {activeTab === 'live' && (
            <>
              <CommentaryFeed balls={balls} />
              <MatchCharts scorecard={currentScorecard} />
            </>
          )}
          {activeTab === 'scorecard' && <ScorecardPanel scorecards={match.scorecards} />}
          {activeTab === 'commentary' && <CommentaryFeed balls={balls} />}
          {activeTab === 'predictions' && (
            <PredictionPanel
              matchId={match.id}
              currentInnings={match.current_innings}
              upcomingOver={match.upcoming_prediction_over}
              maxOvers={match.max_overs}
            />
          )}
          {activeTab === 'leaderboard' && (
            <LeaderboardPanel
              entries={leaderboardEntries}
              currentUserRank={leaderboardData?.current_user_rank}
            />
          )}
          {activeTab === 'chat' && (
            <FanChatPanel
              matchId={match.id}
              messages={chatMessages}
              onLocalAppend={handleChat}
            />
          )}
          {activeTab === 'ask' && <AskMatchPanel matchId={match.id} />}
        </div>

        {/* Desktop Sidebar: Always-visible Prediction Quiz + Live Fan Chat */}
        <aside className="space-y-6 lg:col-span-4">
          {activeTab !== 'predictions' && (
            <PredictionPanel
              matchId={match.id}
              currentInnings={match.current_innings}
              upcomingOver={match.upcoming_prediction_over}
              maxOvers={match.max_overs}
              compact
            />
          )}
          {activeTab !== 'chat' && (
            <FanChatPanel
              matchId={match.id}
              messages={chatMessages}
              onLocalAppend={handleChat}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
