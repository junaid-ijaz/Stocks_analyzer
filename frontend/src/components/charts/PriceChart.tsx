"use client";

import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { fmt } from "@/lib/format";

type Candle = { time: string; open: number; high: number; low: number; close: number; volume: number };
type History = { source: string; candles: Candle[] };

const RANGES = [
  { label: "1M", months: 1 },
  { label: "3M", months: 3 },
  { label: "6M", months: 6 },
  { label: "1Y", months: 12 },
  { label: "3Y", months: 36 },
  { label: "5Y", months: 60 },
];
const MIN_DAYS = 10; // fewer than this isn't worth drawing
const UP = "#059669", DOWN = "#e11d48", LINE = "#257de0";

function showRange(chart: IChartApi, candles: Candle[], months: number) {
  const last = candles[candles.length - 1].time;
  const start = new Date(`${last}T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - months);
  const from = candles.findIndex((c) => c.time >= start.toISOString().slice(0, 10));
  chart.timeScale().setVisibleLogicalRange({ from: from - 0.5, to: candles.length + 1 });
}

/** Daily price and volume, drawn with TradingView's open-source lightweight-charts and our own data. */
export default function PriceChart({ symbol, fairValue }: { symbol: string; fairValue: number | null }) {
  const container = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [failed, setFailed] = useState(false);
  const [months, setMonths] = useState(12);
  const [style, setStyle] = useState<"candles" | "line">("candles");
  const [hover, setHover] = useState<Candle | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/stocks/${symbol}/history`, { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then(setHistory)
      .catch(() => !abort.signal.aborted && setFailed(true));
    return () => abort.abort();
  }, [symbol]);

  const candles = history?.candles;

  useEffect(() => {
    if (!container.current || !candles || candles.length < MIN_DAYS) return;
    const chart = createChart(container.current, {
      autoSize: true,
      layout: { background: { color: "#ffffff" }, textColor: "#71717a", panes: { separatorColor: "#e4e4e7" } },
      grid: { vertLines: { color: "#f4f4f5" }, horzLines: { color: "#f4f4f5" } },
      rightPriceScale: { borderColor: "#e4e4e7" },
      timeScale: { borderColor: "#e4e4e7" },
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
    });
    const price =
      style === "candles"
        ? chart.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false, priceLineVisible: false })
        : chart.addSeries(LineSeries, { color: LINE, lineWidth: 2, priceLineVisible: false });
    price.setData(style === "candles" ? candles : candles.map((c) => ({ time: c.time, value: c.close })));
    if (fairValue) price.createPriceLine({ price: fairValue, color: "#52525b", lineWidth: 1, lineStyle: 2, title: "Fair value" });

    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, 1);
    volume.setData(candles.map((c) => ({ time: c.time, value: c.volume, color: c.close >= c.open ? `${UP}80` : `${DOWN}80` })));
    chart.panes()[0].setStretchFactor(4);
    chart.panes()[1].setStretchFactor(1);

    const byDay = new Map(candles.map((c) => [c.time, c]));
    chart.subscribeCrosshairMove((e) => setHover(byDay.get(e.time as string) ?? null));
    chartRef.current = chart;
    return () => {
      chartRef.current = null;
      chart.remove();
    };
  }, [candles, style, fairValue]);

  // Runs after the effect above, so a redrawn chart keeps the chosen range.
  useEffect(() => {
    if (chartRef.current && candles) showRange(chartRef.current, candles, months);
  }, [candles, style, fairValue, months]);

  if (failed || (candles && candles.length < MIN_DAYS)) {
    return (
      <p className="py-16 text-center text-sm text-zinc-500">
        {failed
          ? "The price history could not be loaded. Reload the page to try again."
          : `Our price source doesn't have ${symbol} at the moment. The app saves its price on the days it runs and will chart those once there are enough.`}{" "}
        <a href={`https://dps.psx.com.pk/company/${symbol}`} target="_blank" rel="noreferrer" className="underline">
          See the chart on PSX
        </a>
      </p>
    );
  }

  const bar = hover ?? candles?.[candles.length - 1];
  const button = (on: boolean) => `rounded-full px-3 py-1 text-xs ${on ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {RANGES.map((r) => (
          <button key={r.label} aria-pressed={months === r.months} onClick={() => setMonths(r.months)} className={button(months === r.months)}>
            {r.label}
          </button>
        ))}
        <span className="ml-auto flex gap-2">
          {(["candles", "line"] as const).map((s) => (
            <button key={s} aria-pressed={style === s} onClick={() => setStyle(s)} className={`${button(style === s)} capitalize`}>
              {s}
            </button>
          ))}
        </span>
      </div>
      <div className="mb-1 flex min-h-5 flex-wrap gap-x-4 text-xs tabular-nums text-zinc-600">
        {bar && (
          <>
            <span className="font-medium text-zinc-900">{bar.time}</span>
            <span>Open {fmt(bar.open)}</span>
            <span>High {fmt(bar.high)}</span>
            <span>Low {fmt(bar.low)}</span>
            <span>Close {fmt(bar.close)}</span>
            <span>Volume {fmt(bar.volume, 0)}</span>
          </>
        )}
      </div>
      <div ref={container} role="img" aria-label={`Daily price chart for ${symbol}`} className={`h-[560px] w-full ${candles ? "" : "animate-pulse rounded bg-zinc-100"}`} />
      <p className="mt-2 text-xs text-zinc-500">
        {history?.source === "recorded" ? "Daily closes recorded by this app." : "Daily prices from Yahoo Finance; may be delayed."}
        {fairValue ? " Dashed line: estimated fair value, when it falls within the price range shown." : ""} Drag to move through time.
      </p>
    </div>
  );
}
