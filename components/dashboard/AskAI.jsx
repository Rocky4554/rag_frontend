"use client";

import { useRef, useState } from "react";
import { Sparkles, X, Send, Loader2, Check } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";
const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_URL || "https://mcp.answerflowai.in/agent";

// The session cookie is httpOnly on the API host, so trade it for a short bearer token the agent accepts.
// Keyed by user: logout is client-side navigation, so module state outlives it.
let cached = { uid: null, token: null, exp: 0 };
async function agentToken(uid) {
  if (cached.token && cached.uid === uid && Date.now() < cached.exp - 30_000) return cached.token;
  const res = await fetch(`${API_BASE_URL}/oauth/agent-token`, { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Please sign in again.");
  const data = await res.json();
  cached = { uid, token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

async function callAgent(uid, path, body) {
  const res = await fetch(AGENT_URL + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await agentToken(uid)}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) cached = { uid: null, token: null, exp: 0 };
  if (!res.ok) throw new Error(data.error || `Ask AI failed (${res.status})`);
  return data;
}

// Plain-text view of a confirmed action's result, shown in the chat and kept in history for the next turn.
function describeResult(tool, result) {
  if (tool === "generate_quiz" && Array.isArray(result?.quiz)) {
    return "Quiz created and saved to History:\n" + result.quiz.map((q, i) => `${i + 1}. ${q.question ?? q.q ?? JSON.stringify(q)}`).join("\n");
  }
  if (tool === "add_text_document" && result?.sessionId) return `Document added (sessionId ${result.sessionId}).`;
  if (tool === "delete_document" && result?.success) return "Document deleted.";
  return `Done: ${JSON.stringify(result).slice(0, 1500)}`;
}

export default function AskAI() {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("code");
  const [messages, setMessages] = useState([]); // {role, content, pending?}
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [actions, setActions] = useState({}); // action -> "running" | "done" | error text
  const endRef = useRef(null);

  const scroll = () => setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 0);

  async function send(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const next = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setBusy(true);
    scroll();
    try {
      const history = next.slice(-20).map(({ role, content }) => ({ role, content: content.slice(0, 4000) }));
      const out = await callAgent(uid, "", { mode, messages: history });
      setMessages([...next, { role: "assistant", content: out.reply || "(no reply)", pending: out.pending }]);
    } catch (err) {
      setMessages([...next, { role: "assistant", content: `Sorry: ${err.message}` }]);
    } finally {
      setBusy(false);
      scroll();
    }
  }

  async function confirm(p) {
    setActions((a) => ({ ...a, [p.action]: "running" }));
    try {
      const out = await callAgent(uid, "/confirm", { action: p.action });
      setActions((a) => ({ ...a, [p.action]: "done" }));
      setMessages((m) => [...m, { role: "assistant", content: describeResult(out.tool, out.result) }]);
      scroll();
    } catch (err) {
      setActions((a) => ({ ...a, [p.action]: err.message }));
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Open Ask AI"
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-medium text-white shadow-lg hover:opacity-90 cursor-pointer"
      >
        <Sparkles size={16} /> Ask AI
      </button>
    );
  }

  return (
    <div role="dialog" aria-label="Ask AI" className="fixed bottom-5 right-5 z-50 flex h-[min(600px,80dvh)] w-[min(400px,calc(100vw-2.5rem))] flex-col rounded-2xl border border-border bg-bg-card shadow-2xl">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 font-medium text-text-primary"><Sparkles size={16} className="text-primary" /> Ask AI</div>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            aria-label="Agent mode"
            title="Code: the AI writes a small script that chains several steps. Classic: one tool call at a time."
            className="rounded-md border border-border bg-bg-elevated px-2 py-1 text-xs text-text-secondary"
          >
            <option value="code">Code mode</option>
            <option value="classic">Classic</option>
            <option value="search">Search + execute</option>
          </select>
          <button onClick={() => setOpen(false)} aria-label="Close Ask AI" className="rounded-md p-1 hover:bg-bg-elevated cursor-pointer"><X size={16} /></button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-text-muted">Ask how AnswerFlow works, or ask me to do something: &ldquo;summarize my latest document&rdquo;, &ldquo;make a 5-question quiz on chapter 2&rdquo;, &ldquo;how did my last interview go?&rdquo;</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={`whitespace-pre-wrap rounded-xl px-3 py-2 ${m.role === "user" ? "max-w-[85%] bg-primary text-white" : "bg-bg-elevated text-text-primary"}`}>
              {m.content}
            </div>
            {m.pending?.map((p) => {
              const state = actions[p.action];
              return (
                <div key={p.action} className="mt-2 rounded-xl border border-border p-3">
                  <p className="mb-2 text-text-secondary">{p.summary}</p>
                  {state === "done" ? (
                    <p className="flex items-center gap-1 text-success"><Check size={14} /> Done</p>
                  ) : (
                    <>
                      <button
                        onClick={() => confirm(p)}
                        disabled={state === "running"}
                        className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
                      >
                        {state === "running" ? "Working…" : "Confirm"}
                      </button>
                      {state && state !== "running" && <p className="mt-1 text-xs text-error">{state}</p>}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {busy && <div className="flex items-center gap-2 text-text-muted"><Loader2 size={14} className="animate-spin" /> Thinking…</div>}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask or tell me what to do…"
          aria-label="Message"
          maxLength={4000}
          className="flex-1 rounded-lg border border-border bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-primary"
        />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="rounded-lg bg-primary px-3 text-white disabled:opacity-50 cursor-pointer">
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
