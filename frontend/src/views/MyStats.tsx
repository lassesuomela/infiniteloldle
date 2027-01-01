import PageMeta from "../components/layout/PageMeta";
import Stats from "../components/stats/MyStats";

export default function MyStats() {
  return (
    <div className="container pb-5" id="myStats">
      <PageMeta
        title="Infinite LoLdle - My statistics"
        description="Infiniteloldle.com - My statistics"
        path="/stats/me"
        noIndex
      />

      <h3 className="text-center pb-3 pt-4">My stats</h3>

      <div className="text-center card p-5 pb-5">
        <Stats />
      </div>
      <br />
    </div>
  );
}
