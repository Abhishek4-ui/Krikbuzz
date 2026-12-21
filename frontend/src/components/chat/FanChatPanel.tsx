import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, MessageSquare, Send } from 'lucide-react';
import { matchApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import type { ChatMessage } from '../../types';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  onLocalAppend?: (msg: ChatMessage) => void;
}

export function FanChatPanel({ matchId, messages, onLocalAppend }: FanChatPanelProps) {
  const { user } = useAuthStore();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setErrorMsg(null);
    setSending(true);
    try {
      const res = await matchApi.postChat(matchId, trimmed);
      setText('');
      onLocalAppend?.(res.message);
    } catch (err: any) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 422) {
        setErrorMsg(detail || 'Message blocked by AI moderation.');
      } else if (status === 429) {
        setErrorMsg(detail || 'Slow down! Maximum 5 messages per 10 seconds.');
      } else {
        setErrorMsg(detail || 'Failed to send message. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="card flex h-[430px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-navy-700">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <MessageSquare className="h-4 w-4 text-pitch-500" />
          Live Fan Chat
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          AI Moderated &bull; 5 msgs / 10s
        </span>
      </div>

      <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
            <MessageSquare className="mb-2 h-8 w-8 opacity-30" />
            <p>No messages yet. Cheer for your team!</p>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className="rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-navy-950/70"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-pitch-600 dark:text-pitch-400">
                  {m.user_name}
                </span>
                {m.created_at && (
                  <span className="text-[10px] text-slate-400">
                    {new Date(m.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
              <p className="mt-1 break-words text-slate-800 dark:text-slate-200">{m.text}</p>
            </div>
          ))
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mx-3 mb-2 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="border-t border-slate-200 p-3 dark:border-navy-700">
        {user ? (
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              aria-label="Fan chat message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="Say something about the match..."
              className="input-field py-2 text-xs"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="btn-primary px-3 py-2"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Sign in to join the live chat.</span>
            <Link to="/login" className="font-semibold text-pitch-600 hover:underline dark:text-pitch-400">
              Login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
