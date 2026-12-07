"use client";
import { useEffect, useState } from "react";
import type { UIMessage } from "ai";
import { Loader2 } from "lucide-react";
import { ChatView } from "./chat-view";

export function ConversationLoader({ id }: { id: string }) {
  const [messages, setMessages] = useState<UIMessage[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/conversations/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { messages?: UIMessage[] }).messages ?? [] : []))
      .catch(() => [] as UIMessage[])
      .then((m) => alive && setMessages(m));
    return () => { alive = false; };
  }, [id]);

  if (!messages)
    return (
      <div className="flex h-full items-center justify-center text-muted" role="status">
        <Loader2 className="size-5 animate-spin" />
        <span className="sr-only">Sohbet yükleniyor</span>
      </div>
    );
  return <ChatView id={id} initialMessages={messages} />;
}
