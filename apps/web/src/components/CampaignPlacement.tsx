"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Message = { candidateName: string; sponsor: string; message: string; creativeUrl: string };

export function CampaignPlacement({ slotId }: { slotId: string }) {
  const container = useRef<HTMLElement>(null);
  const [ad, setAd] = useState<Message | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
      void fetch(`${base}/ads/${encodeURIComponent(slotId)}/serve`, {
        method: "POST", credentials: base.startsWith("/") ? "same-origin" : "omit", referrerPolicy: "no-referrer", signal: controller.signal,
      }).then(async res => { if (res.status === 200) setAd(await res.json()); }).catch(() => {});
    });
    if (container.current) observer.observe(container.current);
    return () => { observer.disconnect(); controller.abort(); };
  }, [slotId]);
  return <aside ref={container} className={ad ? "ivCard border-dashed bg-page p-5" : "h-px"}>{ad && <>
    <div className="flex justify-between gap-2"><span className="ivKicker">Paid campaign message</span><Link className="text-xs text-accent underline" href="/transparency">View rotation</Link></div>
    <h2 className="mt-3 font-semibold">{ad.candidateName}</h2><p className="mt-1 text-sm">{ad.message}</p>
    <p className="mt-3 text-xs text-muted">Paid for by {ad.sponsor} · <a href={ad.creativeUrl} target="_blank" rel="sponsored noopener noreferrer" className="text-accent underline">Visit campaign</a></p>
  </>}</aside>;
}
