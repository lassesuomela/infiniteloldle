import PageMeta from "../components/layout/PageMeta";
import ScoreBoardData from "../components/stats/ScoreBoardData";

export default function ScoreBoard() {
  return (
    <div className="container">
      <PageMeta
        title="Infinite LoLdle - Leaderboard"
        description="Check out the top League of Legends quiz players and their scores."
        path="/leaderboard"
      />

      <ScoreBoardData />
    </div>
  );
}
