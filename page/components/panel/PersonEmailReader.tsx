// Inline email reader — renders inside the person editor area (replacing the
// former ThreadModal). A "Back" button returns to the person view. Reply /
// Reply All / Forward call @rightplace/email.openCompose, which answers the Email
// Resource holding the account and opens its composer there; this page then
// opens that Resource's tab (the desktop compose window was retired 2026-12-11).
//
// The reader component in the email applet (EmailMessageViewer, ~3.5k lines) is
// a HOST component bound to @tauri-apps + host stores and can't be imported
// across the bundle boundary (rule #28), so this mirrors its header + layout
// and reuses the email applet's read methods for content.

import { useState, useEffect } from "react";
import { ArrowLeft, Reply, ReplyAll, Forward, Loader2 } from "lucide-react";
import { useToast } from "@rightplace/ui";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { callMethod } from "../../sources/types.js";
import EmailBodyFrame from "./EmailBodyFrame.js";

type ComposeMode = "reply" | "replyAll" | "forward";

/** A loaded message body, or "error" when the fetch failed. */
type LoadedBody = { bodyText: string | null; bodyHtml: string | null } | "error";

export interface PersonEmailReaderProps {
  ctx: AppletCtx;
  threadId: number | null;
  messageId: number;
  accountId: number;
  onBack: () => void;
}

interface ThreadMsg {
  id: number;
  fromName?: string | null;
  fromAddress?: string | null;
  toAddresses?: string | null;
  ccAddresses?: string | null;
  date?: string | number | null;
  snippet?: string | null;
}

/** Format a stored address column (JSON array or plain string) for display. */
function fmtAddrs(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.map(String).filter(Boolean).join(", ");
  } catch {
    /* not JSON — fall through */
  }
  return String(raw);
}

export default function PersonEmailReader({ ctx, threadId, messageId, accountId, onBack }: PersonEmailReaderProps) {
  const toast = useToast();
  const [msgs, setMsgs] = useState<ThreadMsg[] | null>(null);
  const [subject, setSubject] = useState("");
  const [bodies, setBodies] = useState<Record<number, LoadedBody>>({});
  const [expanded, setExpanded] = useState<number | null>(messageId);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        if (threadId != null) {
          // getThread returns the Thread object (subject/metadata) only — the
          // message rows come from listMessages(threadId). mailboxId is unused
          // by the thread query but required by the params schema, so pass 0.
          const [t, rows] = await Promise.all([
            callMethod<{ subject?: string } | null>(ctx, "@rightplace/email.getThread", { threadId }),
            callMethod<ThreadMsg[]>(ctx, "@rightplace/email.listMessages", {
              mailboxId: 0,
              threadId,
              limit: 200,
            }),
          ]);
          setSubject(t?.subject ?? "");
          setMsgs(rows ?? []);
        } else {
          const m = await callMethod<ThreadMsg & { subject?: string }>(ctx, "@rightplace/email.get", { messageId });
          setSubject(m?.subject ?? "");
          setMsgs(m ? [m] : []);
        }
      } catch (e) {
        setError(String(e));
      }
    })();
  }, [ctx, threadId, messageId]);

  useEffect(() => {
    if (expanded == null || bodies[expanded] !== undefined) return;
    void callMethod<{ bodyText?: string | null; bodyHtml?: string | null }>(
      ctx,
      "@rightplace/email.getBody",
      { messageId: expanded },
    )
      .then((b) =>
        // Keep both parts — EmailBodyFrame renders the HTML part in a sandboxed
        // iframe (same mechanism as the Mail reader), text as a fallback.
        setBodies((prev) => ({
          ...prev,
          [expanded]: { bodyText: b?.bodyText ?? null, bodyHtml: b?.bodyHtml ?? null },
        })),
      )
      .catch(() => setBodies((prev) => ({ ...prev, [expanded]: "error" })));
  }, [expanded, ctx, bodies]);

  // Reply/forward act on the message you're reading (the expanded one), else
  // the message you clicked in the timeline.
  const targetMessageId = expanded ?? messageId;

  const compose = async (mode: ComposeMode) => {
    if (composing) return;
    setComposing(true);
    try {
      const opened = await callMethod<{ resourceId?: string | null } | null>(ctx, "@rightplace/email.openCompose", {
        accountId,
        mode,
        replyToId: targetMessageId,
      });
      if (opened?.resourceId) {
        await ctx.sdk.workspaces?.openResource?.({ resourceId: opened.resourceId, appletId: "@rightplace/email" });
      }
    } catch (e) {
      toast({ title: "Couldn't open the composer", message: String(e), severity: "error" });
    } finally {
      setComposing(false);
    }
  };

  const composeBtns: { mode: ComposeMode; label: string; Icon: typeof Reply }[] = [
    { mode: "reply", label: "Reply", Icon: Reply },
    { mode: "replyAll", label: "Reply All", Icon: ReplyAll },
    { mode: "forward", label: "Forward", Icon: Forward },
  ];

  return (
    <div className="comp-person-email-reader flex h-full min-h-0 flex-col bg-card">
      {/* Toolbar 1: Back + subject/title. */}
      <div
        className="comp-person-email-reader__header shrink-0 flex items-center gap-2 border-b border-border/40 px-2"
        style={{ height: "var(--toolbar-height)" }}
      >
        <button
          type="button"
          onClick={onBack}
          className="comp-person-email-reader__back flex shrink-0 items-center gap-1 rounded-md px-2 py-1 hover:bg-foreground/5"
        >
          <ArrowLeft size={14} className="opacity-70" />
          <span>Back</span>
        </button>
        <h2 className="comp-person-email-reader__subject min-w-0 flex-1 truncate font-medium tracking-tight">
          {subject || "Conversation"}
        </h2>
      </div>

      {/* Toolbar 2: compose actions (Reply / Reply All / Forward), under the title. */}
      <div
        className="comp-person-email-reader__toolbar shrink-0 flex items-center gap-0.5 border-b border-border/40 px-2"
        style={{ height: "var(--toolbar-height)" }}
      >
        {composeBtns.map(({ mode, label, Icon }) => (
          <button
            key={mode}
            type="button"
            title={label}
            disabled={composing}
            onClick={() => void compose(mode)}
            className="comp-person-email-reader__action flex items-center gap-1 rounded-md px-2 py-1 hover:bg-foreground/5 disabled:opacity-70"
          >
            <Icon size={14} className="opacity-70" />
            <span className="comp-person-email-reader__action-label">{label}</span>
          </button>
        ))}
      </div>

      {/* Body: the thread's messages, expandable. */}
      <div className="comp-person-email-reader__list min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-destructive">{error}</p>}
        {!msgs && !error && (
          <div className="flex justify-center py-6">
            <Loader2 size={16} className="animate-spin opacity-70" />
          </div>
        )}
        {msgs && msgs.length === 0 && !error && (
          <p className="px-1 py-6 text-center opacity-70">No messages found for this conversation.</p>
        )}
        {msgs?.map((m) => {
          const to = fmtAddrs(m.toAddresses);
          const cc = fmtAddrs(m.ccAddresses);
          const body = bodies[m.id];
          return (
            <div key={m.id} className="comp-person-email-reader__msg rounded-md border border-border/40">
              <button
                type="button"
                onClick={() => setExpanded(expanded === m.id ? null : m.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-foreground/[0.03]"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{m.fromName || m.fromAddress}</span>
                <span className="shrink-0 opacity-70">{m.date ? new Date(m.date).toLocaleString() : ""}</span>
              </button>
              {expanded === m.id && (
                <div className="border-t border-border/40 px-3 py-2.5">
                  <div className="comp-person-email-reader__meta mb-2.5 space-y-0.5">
                    <div className="comp-person-email-reader__meta-row">
                      <span className="opacity-70">From: </span>
                      {[m.fromName, m.fromAddress ? `<${m.fromAddress}>` : ""].filter(Boolean).join(" ")}
                    </div>
                    {to && (
                      <div className="comp-person-email-reader__meta-row break-words">
                        <span className="opacity-70">To: </span>
                        {to}
                      </div>
                    )}
                    {cc && (
                      <div className="comp-person-email-reader__meta-row break-words">
                        <span className="opacity-70">Cc: </span>
                        {cc}
                      </div>
                    )}
                    {m.date && (
                      <div className="comp-person-email-reader__meta-row">
                        <span className="opacity-70">Date: </span>
                        {new Date(m.date).toLocaleString(undefined, {
                          weekday: "short",
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </div>
                    )}
                  </div>
                  {body === undefined ? (
                    <Loader2 size={13} className="animate-spin opacity-70" />
                  ) : body === "error" ? (
                    <p className="comp-person-email-reader__body opacity-70">(couldn't load body)</p>
                  ) : body.bodyHtml?.trim() || body.bodyText?.trim() ? (
                    <EmailBodyFrame bodyText={body.bodyText} bodyHtml={body.bodyHtml} />
                  ) : (
                    <p className="comp-person-email-reader__body opacity-70">{m.snippet || "(no content)"}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
