"use client";
import { createContext, useContext } from "react";

export type ChatActions = {
  /** Giriş kutusunu SQL sonucu modunda, verilen ön ekle açar. */
  openSqlPaste: (prefill?: string) => void;
  sendText: (text: string) => void;
};
export const ChatActionsContext = createContext<ChatActions>({ openSqlPaste: () => {}, sendText: () => {} });
export const useChatActions = () => useContext(ChatActionsContext);
