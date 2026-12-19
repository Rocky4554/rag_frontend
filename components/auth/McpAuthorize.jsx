"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import api from "@/lib/api";
import LoginForm from "@/components/auth/LoginForm";

// Plain fetch on purpose: the axios instance redirects to /login on a 401, which would lose the txn.
const API = api.defaults.baseURL;

export default function McpAuthorize() {
  const txn = useSearchParams().get("txn");
  const { user, loading } = useAuth();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(txn ? "" : "This link is missing its request id. Start again from your app.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!txn) return;
    fetch(`${API}/oauth/txn?txn=${encodeURIComponent(txn)}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setInfo(body);
      })
      .catch((e) => setError(e.message || "Could not load this request."));
  }, [txn]);

  async function decide(decision) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`${API}/oauth/consent`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txn, decision }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "Something went wrong.");
      window.location.href = body.redirect; // back to the AI app, with a code or access_denied
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  let content;
  if (error) {
    content = <p className="text-center text-red-500">{error}</p>;
  } else if (loading || !info) {
    content = <Loader2 className="mx-auto h-6 w-6 animate-spin text-text-muted" />;
  } else if (!user) {
    content = (
      <>
        <p className="mb-6 text-center text-text-secondary">
          Sign in to continue connecting <b className="text-text-primary">{info.client_name}</b>.
        </p>
        <LoginForm onSuccess={() => {}} />
      </>
    );
  } else {
    content = (
      <div className="text-center">
        <ShieldCheck className="mx-auto mb-4 h-10 w-10 text-primary" />
        <h1 className="mb-2 text-2xl font-bold text-text-primary">Allow access?</h1>
        <p className="mb-2 text-text-secondary">
          <b className="text-text-primary">{info.client_name}</b> wants to access your AnswerFlow documents as{" "}
          <b className="text-text-primary">{user.email}</b>.
        </p>
        <p className="mb-6 text-sm text-text-muted">
          You&apos;ll be sent back to {info.redirect_host}. Only continue if you started this connection.
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => decide("deny")}
            disabled={busy}
            className={cn(
              "flex-1 rounded-lg border border-border py-3 font-semibold text-text-primary cursor-pointer",
              "hover:bg-bg-card transition-colors disabled:opacity-50"
            )}
          >
            Deny
          </button>
          <button
            onClick={() => decide("allow")}
            disabled={busy}
            className={cn(
              "flex-1 rounded-lg py-3 font-semibold text-white cursor-pointer",
              "bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity disabled:opacity-50"
            )}
          >
            {busy ? "Working..." : "Allow"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-card p-6">
      <div className="w-full max-w-md">{content}</div>
    </div>
  );
}
