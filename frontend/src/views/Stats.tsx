import PageMeta from "../components/layout/PageMeta";
import StatsData from "../components/stats/StatsData";
import VersusStats from "../components/stats/VersusStats";

export default function ScoreBoard() {
  return (
    <div className="container pb-5">
      <PageMeta
        title="Infinite LoLdle - Statistics"
        description="Infiniteloldle.com - Statistics"
        path="/stats"
      />

      <h1 className="h3 text-center pb-3 pt-4">Statistics</h1>
      <div className="text-center card p-5 pb-5">
        <StatsData />
      </div>
      <br />
      <div className="text-center card p-3 p-md-5">
        <VersusStats />
      </div>
      <br />
    </div>
  );
}
