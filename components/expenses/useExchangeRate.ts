"use client";

import { useEffect, useState } from "react";

export type ExchangeRate =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "found"; rate: number; day: string };

/** The rate from one currency to another on a day; asks for none when they're the same. */
export function useExchangeRate(from: string, to: string, date: string): ExchangeRate {
  const key = `${from} ${to} ${date}`;
  const [answer, setAnswer] = useState<{ key: string; rate: ExchangeRate } | null>(null);

  useEffect(() => {
    if (from === to || !date) return;
    const request = new AbortController();
    // A day typed on a keyboard passes through other valid days on the way.
    const timer = window.setTimeout(async () => {
      const rate = await fetchRate(from, to, date, request.signal);
      if (!request.signal.aborted) setAnswer({ key: `${from} ${to} ${date}`, rate });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [from, to, date]);

  if (!date) return { status: "failed" };
  return answer?.key === key ? answer.rate : { status: "loading" };
}

async function fetchRate(
  from: string,
  to: string,
  date: string,
  signal: AbortSignal,
): Promise<ExchangeRate> {
  try {
    const response = await fetch(`/api/exchange-rate?${new URLSearchParams({ from, to, date })}`, {
      signal,
    });
    if (!response.ok) return { status: "failed" };
    const { rate, day }: { rate: number; day: string } = await response.json();
    return { status: "found", rate, day };
  } catch {
    return { status: "failed" };
  }
}
