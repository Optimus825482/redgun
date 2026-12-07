"use client";
import { createContext, useContext } from "react";

export type ClientSettings = {
  assistantName: string;
  ttsEnabled: boolean;
  ttsVoice: string | null;
  sttMode: string;
};

const AppContext = createContext<ClientSettings>({ assistantName: "", ttsEnabled: false, ttsVoice: null, sttMode: "browser" });

export function AppProvider({ value, children }: { value: ClientSettings; children: React.ReactNode }) {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
export const useAppSettings = () => useContext(AppContext);

/** Kabuk ↔ sayfa olayları */
export const EVENTS = {
  conversationsChanged: "redgun:conversations-changed",
  newChat: "redgun:new-chat",
} as const;
export const emit = (name: string) => window.dispatchEvent(new Event(name));

/** Ad boşsa gösterim adı */
export const displayName = (name: string) => name.trim() || "Asistan";
