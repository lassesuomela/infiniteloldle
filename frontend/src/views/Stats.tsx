import { Helmet } from "react-helmet-async";
import StatsData from "../components/stats/StatsData";
import VersusStats from "../components/stats/VersusStats";

export default function ScoreBoard() {
  return (
    <div className="container pb-5">
      <Helmet>
        <title>Infinite LoLdle - Statistics</title>
        <meta name="description" content="Infiniteloldle.com - Statistics" />
      </Helmet>

      <h3 className="text-center pb-3 pt-4">Statistics</h3>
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
