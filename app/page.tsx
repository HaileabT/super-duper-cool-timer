import Manager from "./Manager";
import Timer from "./Timer";
import StatsSheet from "./stats/StatsSheet";
import StatsView, { type Params } from "./stats/StatsView";
import { computeStats, getActiveTimer, listTasks, taskTotals } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<Params & { view?: string }> }) {
  const q = await searchParams;
  const statsOpen = q.view === "stats";
  const all = listTasks(true);
  const totals = taskTotals();
  const st = computeStats();
  return (
    <>
    <Timer
      covered={statsOpen}
      tasks={all.filter((t) => !t.archived)}
      totals={totals}
      active={getActiveTimer()}
      summary={{ todaySec: st.todaySec, weekSec: st.weekSec, streak: st.overallStreak }}
    >
      <Manager tasks={all} totals={totals} />
    </Timer>
    {statsOpen && (
      <StatsSheet>
        <StatsView q={q} />
      </StatsSheet>
    )}
    </>
  );
}
