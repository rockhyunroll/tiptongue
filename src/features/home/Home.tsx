import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button, SampleNotice } from "../../components/ui";
import type { StartResult } from "../../data/study";
import { FREE_DAILY_WORDS, localDate } from "../../domain/learning/usage";
import { growth, onboarding, study } from "../app-study";
import { StairWorld } from "./StairWorld";

type Overview = Awaited<ReturnType<typeof study.overview>>;

const REASONS = {
  goalDone: "Today’s goal is done.",
  limit: "You have used today’s 5 free words.",
  nothing: "There are no words available for this right now.",
  locked: "Extra study is part of the paid plan.",
};

export function Home() {
  const [data, setData] = useState<Overview | null>(null);
  const [notice, setNotice] = useState("");
  const [type, setType] = useState<"extraAuto" | "extraReview" | "favorites">(
    "extraAuto",
  );
  const [count, setCount] = useState(3);
  const [stairs, setStairs] = useState<Awaited<
    ReturnType<typeof growth.stairs>
  > | null>(null);
  const [tier, setTier] = useState("");
  const navigate = useNavigate();

  // A first visit with nothing studied yet goes through setup first (docs/12 3).
  useEffect(() => {
    onboarding
      .firstRun()
      .then(
        (first) => first && navigate("/welcome", { replace: true }),
        console.error,
      );
  }, [navigate]);

  // Re-read when the app comes back to the front and when the local date turns over.
  useEffect(() => {
    let date = localDate(new Date());
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      study
        .overview()
        .then(setData, () => setNotice("Could not open local storage."));
    };
    const tick = setInterval(() => {
      const today = localDate(new Date());
      if (today === date) return;
      date = today;
      setNotice("");
      refresh();
    }, 15_000);
    const events = ["focus", "pageshow"] as const;
    events.forEach((e) => window.addEventListener(e, refresh));
    document.addEventListener("visibilitychange", refresh);
    refresh();
    growth.stairs().then(setStairs, console.error);
    growth.league().then((l) => setTier(l.tier), console.error);
    return () => {
      clearInterval(tick);
      events.forEach((e) => window.removeEventListener(e, refresh));
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  async function open(request: () => Promise<StartResult>) {
    try {
      void navigator.storage?.persist?.(); // ask the browser not to evict study history
      const result = await request();
      if ("session" in result) navigate(`/study/${result.session.sessionId}`);
      else setNotice(REASONS[result.reason]);
    } catch (error) {
      console.error(error);
      setNotice("Could not save. Nothing was started.");
    }
  }

  if (!data) return <p>{notice || "Loading…"}</p>;
  const { settings, usage, active, date, goal } = data;
  const todayOpen = active.some((s) => s.learningDate === date);
  const done = usage.completedWordIds.length;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-green-800">Korvoca</h1>
        {stairs && (
          <div className="flex gap-1 text-sm font-bold">
            <p data-testid="home-streak" className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">
              🔥 {stairs.streak} day streak
            </p>
            <p aria-hidden="true" className="rounded-full bg-white px-3 py-1">
              🪜 {stairs.total}
            </p>
          </div>
        )}
      </div>
      {study.content.isSample && <SampleNotice />}
      {stairs && (
        <div className="relative">
          <StairWorld
            key={`${stairs.from}-${stairs.total}`}
            from={stairs.from}
            to={stairs.total}
            onDone={() => void growth.markShown().catch(console.error)}
          />
          <p className="absolute top-2 left-2 rounded-2xl bg-white px-3 py-1 text-sm font-semibold shadow">
            {usage.goalMetAt ? "Nice work today!" : "Ready to climb?"}
          </p>
        </div>
      )}

      {active.map((s) => (
        <Button
          key={s.sessionId}
          primary
          className="w-full"
          onClick={() => navigate(`/study/${s.sessionId}`)}
        >
          Resume{" "}
          {s.learningDate === date
            ? "today’s session"
            : `session from ${s.learningDate}`}{" "}
          ({Object.keys(s.completed).length}/{s.target})
        </Button>
      ))}
      {!todayOpen && (
          <Button
            primary
            className="w-full"
            onClick={() => open(() => study.start("daily"))}
          >
            Start today’s study
          </Button>
      )}

      <section className="card">
        <p className="text-lg">
          Today:{" "}
          <b data-testid="today">
            {done}/{goal}
          </b>{" "}
          words
        </p>
        <progress aria-label="Today’s goal" className="h-3 w-full" value={done} max={goal} />
        {settings.plan === "free" && (
          <p className="text-sm text-slate-600">
            Free words used today: {usage.countedWordIds.length}/
            {FREE_DAILY_WORDS}
          </p>
        )}
        {usage.goalMetAt && (
          <p>
            Daily goal reached.
            {done < goal && " You finished every word that was available."}
          </p>
        )}
      </section>
      <div className="grid grid-cols-2 gap-2 text-center">
        <p data-testid="due" className="card">Reviews due: {data.due}</p>
        <Link to="/league" className="card font-semibold">
          🏆 {tier && tier[0]!.toUpperCase() + tier.slice(1)} tier
          <span className="block text-xs font-normal text-slate-500">virtual ranking</span>
        </Link>
      </div>

      {!todayOpen && (
        <>
          {settings.plan === "free" ? (
            <p className="text-sm text-slate-600">
              Extra study is part of the paid plan.{" "}
              <Link to="/profile/plans" className="underline">
                See plans (simulated)
              </Link>
            </p>
          ) : (
            <fieldset className="space-y-2 rounded-lg border border-slate-300 p-3">
              <legend>Extra study</legend>
              <label className="block">
                Type{" "}
                <select
                  className="border"
                  value={type}
                  onChange={(e) => setType(e.target.value as typeof type)}
                >
                  <option value="extraAuto">Mixed</option>
                  <option value="extraReview">Review only</option>
                  <option value="favorites">
                    Saved words (simulated paid plan)
                  </option>
                </select>
              </label>
              <label className="block">
                Words{" "}
                <select
                  className="border"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {[1, 3, 5, 10].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <Button onClick={() => open(() => study.start(type, count))}>
                Start extra study
              </Button>
            </fieldset>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {onboarding.available && (
        <Link to="/welcome/check" className="block underline">
          Level check (not a TOPIK grade)
        </Link>
      )}
    </div>
  );
}
