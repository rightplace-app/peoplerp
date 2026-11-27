// Sandboxed HTML email body — mirrors the email applet's rendering mechanism.
//
// The host EmailMessageViewer renders bodies inside a `sandbox="allow-same-origin"`
// srcDoc iframe (no allow-scripts) built by buildSrcdoc(). That component is
// host-bound (@tauri-apps + host stores) and can't cross the bundle boundary
// (rule #28), so the pure srcdoc helpers below are copied VERBATIM from it and
// the same iframe mechanism is reproduced here.
//
// Difference from the host: remote http(s) images are swapped for a transparent
// pixel instead of being proxied through the host remote-media cache (the bundle
// can't invoke cmd_remote_media_acquire, and loading them directly is CSP-blocked).
// Privacy-safe default — no tracking pixels fire. Inline (cid:/data:) images and
// all HTML/CSS structure render normally.

import { useEffect, useMemo, useRef, useState } from "react";

// ── pure helpers (verbatim from host EmailMessageViewer) ──────────────────
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function stripScripts(html: string): string {
  return html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script\s*>/gi, "");
}

function getThemeColor(varName: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val || fallback;
}

const IMG_SRC_RE = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const BG_ATTR_RE = /\bbackground\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;

function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  const el = document.createElement("textarea");
  el.innerHTML = s;
  return el.value;
}

function collectRemoteImages(html: string): { raw: string; url: string }[] {
  const out: { raw: string; url: string }[] = [];
  const seen = new Set<string>();
  const push = (rawIn: string | undefined) => {
    const raw = (rawIn ?? "").trim();
    if (!raw || seen.has(raw)) return;
    const url = decodeEntities(raw);
    if (!/^https?:\/\//i.test(url)) return;
    seen.add(raw);
    out.push({ raw, url });
  };
  for (const re of [IMG_SRC_RE, BG_ATTR_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) push(m[1] ?? m[2]);
  }
  CSS_URL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CSS_URL_RE.exec(html)) !== null) push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function rewriteRemoteImages(html: string, map: Map<string, string>): string {
  if (map.size === 0) return html;
  let out = html;
  for (const [raw, local] of map) {
    out = out
      .split(`"${raw}"`).join(`"${local}"`)
      .split(`'${raw}'`).join(`'${local}'`)
      .split(`(${raw})`).join(`(${local})`);
  }
  return out;
}

// 1x1 transparent GIF — stands in for a remote image (data: is CSP-allowed).
const TRANSPARENT_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function buildSrcdoc(bodyText: string | null, bodyHtml: string | null): string {
  let html: string;
  if (bodyHtml && bodyHtml.trim()) {
    html = stripScripts(bodyHtml);
    const remote = collectRemoteImages(html);
    if (remote.length > 0) {
      html = rewriteRemoteImages(html, new Map(remote.map(({ raw }) => [raw, TRANSPARENT_PIXEL])));
    }
  } else {
    html = `<pre style="font-family:system-ui,sans-serif;white-space:pre-wrap;font-size:14px;">${escapeHtml(bodyText || "")}</pre>`;
  }

  const fg = getThemeColor("--foreground", "#1a1a1a");
  const bg = getThemeColor("--background", "#ffffff");
  const mutedFg = getThemeColor("--muted-foreground", "#5f6368");
  const border = getThemeColor("--border", "#e0e0e0");
  const link = getThemeColor("--primary", "#1a73e8");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; }
  body {
    margin: 0;
    padding: 4px 2px;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 14px;
    color: ${fg};
    background: transparent;
    line-height: 1.6;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  a { color: ${link}; }
  img { max-width: 100%; height: auto; }
  blockquote {
    border-left: 3px solid ${border};
    padding-left: 14px;
    margin-left: 0;
    color: ${mutedFg};
  }
  table { max-width: 100%; }
  pre { white-space: pre-wrap; word-wrap: break-word; }
</style>
</head>
<body style="background:${bg}">${html}</body>
</html>`;
}

export interface EmailBodyFrameProps {
  bodyText: string | null;
  bodyHtml: string | null;
}

export default function EmailBodyFrame({ bodyText, bodyHtml }: EmailBodyFrameProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(0);
  const srcdoc = useMemo(() => buildSrcdoc(bodyText, bodyHtml), [bodyText, bodyHtml]);

  // Auto-size to content (allow-same-origin grants us contentDocument access).
  // scrolling="no" + explicit height means the message sits in the parent's
  // scroll, exactly like the host reader.
  useEffect(() => {
    const iframe = ref.current;
    if (!iframe) return;
    const measure = () => {
      try {
        const doc = iframe.contentDocument;
        if (!doc) return;
        const h = Math.max(doc.body?.scrollHeight ?? 0, doc.documentElement?.scrollHeight ?? 0);
        if (h > 0) setHeight(h);
      } catch {
        /* cross-origin — shouldn't happen with allow-same-origin */
      }
    };
    const onLoad = () => {
      measure();
      // Re-measure after fonts/late layout settle.
      setTimeout(measure, 120);
      setTimeout(measure, 500);
    };
    iframe.addEventListener("load", onLoad);
    if (iframe.contentDocument?.readyState === "complete") onLoad();
    return () => iframe.removeEventListener("load", onLoad);
  }, [srcdoc]);

  return (
    <iframe
      ref={ref}
      title="Email body"
      className="comp-person-email-reader__frame block w-full border-0 bg-transparent"
      srcDoc={srcdoc}
      sandbox="allow-same-origin"
      scrolling="no"
      style={{ height: height ? `${height}px` : "80px", overflow: "hidden" }}
    />
  );
}
