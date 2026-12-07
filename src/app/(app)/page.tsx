"use client";
import { useEffect, useState } from "react";
import { ChatView, newId } from "@/components/chat/chat-view";
import { EVENTS } from "@/components/shell/app-context";

export default function NewChatPage() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    setId(newId());
    const reset = () => {
      if (window.location.pathname !== "/") window.history.replaceState(null, "", "/");
      setId(newId());
    };
    window.addEventListener(EVENTS.newChat, reset);
    return () => window.removeEventListener(EVENTS.newChat, reset);
  }, []);
  if (!id) return null;
  return <ChatView key={id} id={id} initialMessages={[]} isNew />;
}
