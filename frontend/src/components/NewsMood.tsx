import Link from "next/link";
import { apiGet, type MoodHeadline, type MoodLean, type MoodReading, type MoodResult, type NewsMood as Mood } from "@/lib/api";
import { fmt } from "@/lib/format";

/** Does the news since the last close point to a positive or negative start? Information only. */
export default async function NewsMood({ compact = false }: { compact?: boolean }) {
  const mood = await apiGet<Mood>("/api/news-mood").catch(() => null);
  if (!mood) return null;
  const r = mood.reading;
  const day = dayName(mood.target_day);
  return (
    <section id="news-mood" className="scroll-mt-20 rounded-xl border border-zinc-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{mood.trading ? `Today’s news mood (${day})` : `News mood for ${day}`}</h2>
          <p className="text-sm text-zinc-600">
            {mood.trading
              ? "Our reading of the news, made before the market opened."
              : `What the news since ${possessive(dayName(mood.last_close, false))} close points to for the next session.`}
          </p>
        </div>
        {r && <LeanBadge lean={r.lean} />}
      </div>

      {r ? <Reading r={r} since={dayName(mood.last_close, false)} /> : <p className="mt-4 text-sm text-zinc-600">We didn’t make a call before today’s open. The next one comes after the market closes.</p>}

      {mood.trading && r && <Opened lean={r.lean} moved={mood.open_pct ?? null} result={mood.result ?? null} />}

      {compact ? (
        <p className="mt-4 text-sm">
          <Link href="/news#news-mood" className="font-medium text-emerald-700 hover:underline">See the headlines behind it and how often it was right →</Link>
        </p>
      ) : (
        r && r.counted > 0 && (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Headlines title="Pointing up" effect="positive" items={r.top_good} />
            <Headlines title="Pointing down" effect="negative" items={r.top_bad} />
          </div>
        )
      )}

      {!compact && <Record record={mood.record} />}

      <p className="mt-4 text-xs text-zinc-500">
        A reading of the headlines, not a forecast. Markets often move for reasons that aren’t in the news, and this never changes our fair values or buying prices. We are not financial advisers.
      </p>
    </section>
  );
}

const LEAN: Record<MoodLean, { icon: string; text: string; cls: string }> = {
  positive: { icon: "▲", text: "Leaning positive", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  negative: { icon: "▼", text: "Leaning negative", cls: "bg-rose-50 text-rose-800 ring-rose-200" },
  mixed: { icon: "◆", text: "Mixed", cls: "bg-zinc-100 text-zinc-700 ring-zinc-200" },
  quiet: { icon: "–", text: "Too little news yet", cls: "bg-zinc-50 text-zinc-600 ring-zinc-200" },
};

function LeanBadge({ lean }: { lean: MoodLean }) {
  const l = LEAN[lean];
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-base font-semibold ring-1 ${l.cls}`}>
      <span aria-hidden>{l.icon}</span>
      {l.text}
    </span>
  );
}

function Reading({ r, since }: { r: MoodReading; since: string }) {
  const total = r.positive + r.negative;
  const up = total ? Math.round((r.positive / total) * 100) : 0;
  const plural = (n: number) => `${n} headline${n === 1 ? "" : "s"}`;
  return (
    <div className="mt-4">
      <p className="text-sm">
        {r.counted === 0
          ? `No headlines with a clear effect since ${possessive(since)} close yet. We check the papers every 15 minutes.`
          : `Based on ${plural(r.counted)} since ${possessive(since)} close. ${SUMMARY[r.lean]}`}
      </p>
      {total > 0 && (
        <div className="mt-3 max-w-xl">
          <div className="flex h-2.5 gap-0.5" role="img" aria-label={`Positive ${up}%, negative ${100 - up}%`}>
            {up > 0 && <div className="rounded-full bg-emerald-600" style={{ width: `${up}%` }} />}
            {up < 100 && <div className="rounded-full bg-rose-500" style={{ width: `${100 - up}%` }} />}
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-zinc-600">
            <span className="flex items-center gap-1.5 whitespace-nowrap"><span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden />Positive {up}% · {plural(r.counted_positive)}</span>
            <span className="flex items-center gap-1.5 whitespace-nowrap"><span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden />Negative {100 - up}% · {plural(r.counted_negative)}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">Weighted by how much of the KSE-100 each story touches: news for the whole market counts most.</p>
        </div>
      )}
    </div>
  );
}

const SUMMARY: Record<MoodLean, string> = {
  positive: "Good news clearly outweighs the bad.",
  negative: "Bad news clearly outweighs the good.",
  mixed: "Good and bad news roughly balance out.",
  quiet: "That’s too few to read anything into.",
};

function Opened({ lean, moved, result }: { lean: MoodLean; moved: number | null; result: MoodResult }) {
  if (moved === null) return <p className="mt-3 text-sm text-zinc-600">We note how the KSE-100 opened shortly after 09:45.</p>;
  return (
    <p className="mt-3 text-sm">
      The KSE-100 opened <b className={moved > 0 ? "text-emerald-700" : moved < 0 ? "text-rose-700" : ""}>{signed(moved)}</b>.{" "}
      {result && <ResultText result={result} />}
      {!result && lean !== "quiet" && <span className="text-zinc-600">Mixed calls aren’t scored.</span>}
    </p>
  );
}

function ResultText({ result }: { result: Exclude<MoodResult, null> }) {
  return {
    right: <span className="font-medium text-emerald-700">✓ The call was right.</span>,
    wrong: <span className="font-medium text-rose-700">✗ The call was wrong.</span>,
    flat: <span className="text-zinc-600">Too small a move to call either way.</span>,
  }[result];
}

function Headlines({ title, effect, items }: { title: string; effect: "positive" | "negative"; items: MoodHeadline[] }) {
  return (
    <div>
      <h3 className={`text-sm font-semibold ${effect === "positive" ? "text-emerald-800" : "text-rose-800"}`}>{effect === "positive" ? "▲" : "▼"} {title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-500">Nothing so far.</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {items.map((h) => (
            <li key={h.url} className="text-sm">
              <a href={h.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">{h.title}</a>
              <span className="mt-0.5 block text-xs text-zinc-500">
                {h.source} · {h.scope === "market" ? "Whole market" : h.sectors.join(", ") || "One company"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Record({ record }: { record: Mood["record"] }) {
  const started = record.started ? dayName(record.started, true, true) : null;
  return (
    <div className="mt-5 border-t border-zinc-100 pt-4 text-sm">
      <h3 className="font-semibold">How often was it right?</h3>
      <p className="mt-1 text-zinc-600">
        {record.scored >= 5
          ? `Right ${record.right} of ${record.scored} times, judged by how the KSE-100 opened.`
          : started
            ? `We started keeping score on ${started}. We’ll show how often it was right once there are 5 days to judge (${record.scored} so far).`
            : "We start keeping score with the next call."}{" "}
        Mixed calls, and opening moves under 0.1%, aren’t counted.
      </p>
      {record.days.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium text-emerald-700">Every day so far</summary>
          <div className="relative mt-2 overflow-x-auto">
            <table className="w-full min-w-96 text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 text-left font-medium">Day</th>
                  <th className="py-1.5 text-left font-medium">Our call</th>
                  <th className="py-1.5 text-right font-medium">Opened</th>
                  <th className="py-1.5 text-right font-medium">Closed</th>
                  <th className="py-1.5 pl-4 text-left font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {record.days.map((d) => (
                  <tr key={d.day}>
                    <td className="py-1.5">{dayName(d.day, true, true)}</td>
                    <td className="py-1.5">{LEAN[d.lean].icon} {LEAN[d.lean].text}</td>
                    <td className="py-1.5 text-right tabular-nums">{signed(d.open_pct)}</td>
                    <td className="py-1.5 text-right tabular-nums">{d.close_pct === null ? "—" : signed(d.close_pct)}</td>
                    <td className="py-1.5 pl-4">{d.result === "right" ? "✓ Right" : d.result === "wrong" ? "✗ Wrong" : d.result === "flat" ? "Flat" : "Not scored"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function dayName(iso: string, withDate = true, short = false) {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: short ? "short" : "long", ...(withDate ? { day: "numeric", month: "short" } : {}) });
}

const possessive = (name: string) => `${name}’s`;
const signed = (n: number) => `${n > 0 ? "+" : ""}${fmt(n, 2)}%`;
