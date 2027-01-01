import PageMeta from "../components/layout/PageMeta";
import OldItemGame from "../components/games/OldItemGame";

export default function Splash() {
  return (
    <div>
      <PageMeta
        title="Infinite LoLdle - Guessing legacy items game"
        description="Infiniteloldle.com - Guess League of Legends legacy items by their icons."
        path="/game/item/legacy"
      />
      <OldItemGame />
    </div>
  );
}
