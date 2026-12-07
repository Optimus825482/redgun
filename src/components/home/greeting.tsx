"use client";
import { istanbulParts, useNow } from "./use-now";

export function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return "Günaydın";
  if (hour >= 12 && hour < 17) return "Tünaydın";
  if (hour >= 17 && hour < 22) return "İyi akşamlar";
  return "İyi geceler";
}

export function Greeting() {
  const now = useNow(60000);
  return (
    <h1 className="min-h-9 text-2xl font-semibold tracking-tight text-fg md:text-[30px]">
      {now ? `${greetingFor(istanbulParts(now).hour)}, Tamer` : <span className="inline-block h-7 w-48 animate-pulse rounded bg-surface-2 align-middle" aria-hidden />}
    </h1>
  );
}
