import PageMeta from "../components/layout/PageMeta";
import ItemGame from "../components/games/ItemGame";

export default function Splash() {
  return (
    <div>
      <PageMeta
        title="Infinite LoLdle - Guessing items game"
        description="Infiniteloldle.com - Guess League of Legends items by their icons."
        path="/game/item"
      />
      <ItemGame />
    </div>
  );
}
