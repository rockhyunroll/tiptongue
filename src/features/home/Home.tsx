import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "../../components/ui";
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

// Every expression already studied: they come back through the usual reviews (D-060).
// The video lesson (D-062) is only in VITE_VIDEOS=1 builds: its sentences quote a real video.
const VIDEOS = import.meta.env.VITE_VIDEOS === "1";
const FAN_REASONS = { ...REASONS, nothing: "You have studied every expression in this lesson. They come back in your reviews." };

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
      growth.stairs().then(setStairs, () => setNotice("Could not open local storage."));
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
    return () => {
      clearInterval(tick);
      events.forEach((e) => window.removeEventListener(e, refresh));
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  async function open(request: () => Promise<StartResult>, reasons = REASONS) {
    try {
      void navigator.storage?.persist?.(); // ask the browser not to evict study history
      const result = await request();
      if ("session" in result) navigate(`/study/${result.session.sessionId}`);
      else setNotice(reasons[result.reason]);
    } catch (error) {
      console.error(error);
      setNotice("Could not save. Nothing was started.");
    }
  }

  if (!data || !stairs) return <p>{notice || "Loading…"}</p>;
  const { settings, usage, active, date, goal } = data;
  const today = active.find((s) => s.learningDate === date);
  const todayOpen = !!today;
  const fanOpen = today?.type === "fanLesson" ? today : undefined;
  const fanBlocked = today && !fanOpen;
  const done = usage.completedWordIds.length;
  const resume = (s: Overview["active"][number]) => (
    <Button key={s.sessionId} primary className="min-h-13 w-full flex-1" onClick={() => navigate(`/study/${s.sessionId}`)}>
      Continue {s.type === "fanLesson" ? "fan lesson" : s.type === "videoLesson" ? "video lesson" : s.learningDate === date ? "study" : `session from ${s.learningDate}`} ({Object.keys(s.completed).length}/{s.target})
    </Button>
  );
  return (
    // The sky runs up under the status bar (--top-inset); its content stays below it.
    <div className="-mx-4 mt-[calc(-1rem-var(--top-inset))] -mb-4 flex flex-1 flex-col">
      <StairWorld
        key={`${stairs.from}-${stairs.total}`}
        from={stairs.from}
        to={stairs.total}
        onDone={() => void growth.markShown().catch(console.error)}
        topLeft={
          <p data-testid="home-streak" className="hud">
            🔥 {stairs.streak}<span className="sr-only"> day streak</span>
          </p>
        }
      >
        <h1 className="sr-only">Korvoca</h1>
        <div className="rounded-3xl bg-white/85 px-4 py-1.5 text-center text-xs font-bold">
          <p>
            Today: <span data-testid="today">{done}/{goal}</span> words
            {settings.plan === "free" && (
              <span> · Free words used today: {usage.countedWordIds.length}/{FREE_DAILY_WORDS}</span>
            )}
          </p>
          {usage.goalMetAt && (
            <p>
              Daily goal reached.
              {done < goal && " You finished every word that was available."}
            </p>
          )}
        </div>
        {notice && <p role="status" className="rounded-2xl bg-white px-4 py-2 text-center">{notice}</p>}
        {active.filter((s) => s.learningDate !== date).map(resume)}
        <div className="relative flex w-full gap-2">
          {data.due > 0 && (
            <p data-testid="due" className="pointer-events-none absolute -top-5 right-4 z-10 rounded-xl bg-[#ffd43b] px-2.5 py-1 text-xs font-extrabold text-[#4a3500] after:absolute after:top-full after:right-5 after:border-x-6 after:border-t-6 after:border-x-transparent after:border-t-[#ffd43b]">
              {data.due} {data.due === 1 ? "review" : "reviews"}
            </p>
          )}
          <Link to="/profile" aria-label="Settings" className="btn btn-plain flex min-h-13 w-13 shrink-0 items-center justify-center px-0">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </Link>
          {active.filter((s) => s.learningDate === date).map(resume)}
          {!todayOpen && (
            <Button primary className="min-h-13 flex-1" onClick={() => open(() => study.start("daily"))}>
              Start study ({done}/{goal})
            </Button>
          )}
        </div>
        {/* Always shown. One open session per day: an open fan lesson continues, another session blocks it. */}
        <Button
          className="min-h-13 w-full"
          disabled={!!fanBlocked}
          aria-describedby={fanBlocked ? "fan-blocked" : undefined}
          onClick={() => (fanOpen ? navigate(`/study/${fanOpen.sessionId}`) : open(() => study.start("fanLesson"), FAN_REASONS))}
        >
          <span className="block">K-pop Fan Korean</span>
          <span className="block text-xs font-semibold text-slate-600">
            {fanOpen
              ? `Continue · How I became a fan (${Object.keys(fanOpen.completed).length}/${fanOpen.target})`
              : "Lesson 1 · How I became a fan"}
          </span>
        </Button>
        {VIDEOS && (
          <Button
            className="min-h-13 w-full"
            disabled={!!today && today.type !== "videoLesson"}
            aria-describedby={today && today.type !== "videoLesson" ? "fan-blocked" : undefined}
            onClick={() => (today?.type === "videoLesson" ? navigate(`/study/${today.sessionId}`) : open(() => study.start("videoLesson"), FAN_REASONS))}
          >
            <span className="block">Korean on the road · V’s Drive Vlog</span>
            <span className="block text-xs font-semibold text-slate-600">
              {today?.type === "videoLesson"
                ? `Continue (${Object.keys(today.completed).length}/${today.target})`
                : "Video lesson · listen to the original"}
            </span>
          </Button>
        )}
        {(fanBlocked || (VIDEOS && today && today.type !== "videoLesson")) && (
          <p id="fan-blocked" className="-mt-1 text-center text-xs font-semibold text-slate-700">
            Finish or end your current study session to start this lesson.
          </p>
        )}
        {!todayOpen &&
          (settings.plan === "free" ? (
            <Link to="/profile/plans" className="btn btn-plain flex min-h-13 w-full items-center justify-center">
              Get Membership
            </Link>
          ) : (
            <>
              <Button className="min-h-13 w-full" popoverTarget="extra-study">
                Extra study
              </Button>
              <div id="extra-study" popover="auto" className="card m-auto w-[min(22rem,calc(100%-2rem))] shadow-xl backdrop:bg-black/40">
                <fieldset className="space-y-1">
                  <legend className="float-left w-full font-extrabold">Extra study</legend>
                  <label className="row clear-left">
                    Type
                    <select
                      className="pick"
                      value={type}
                      onChange={(e) => setType(e.target.value as typeof type)}
                    >
                      <option value="extraAuto">Mixed</option>
                      <option value="extraReview">Review only</option>
                      <option value="favorites">Saved words</option>
                    </select>
                  </label>
                  <label className="row">
                    Words
                    <select
                      className="pick"
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                    >
                      {[1, 3, 5, 10].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <Button primary className="w-full" onClick={() => open(() => study.start(type, count))}>
                    Start extra study
                  </Button>
                </fieldset>
              </div>
            </>
          ))}
      </StairWorld>
    </div>
  );
}
