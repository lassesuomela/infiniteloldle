import PageMeta from "../components/layout/PageMeta";
import AbilitySpriteGame from "../components/games/AbilitySpriteGame";

export default function Ability() {
  return (
    <div>
      <PageMeta
        title="Infinite LoLdle - Guessing champion abilities"
        description="Infiniteloldle.com - Guess League of Legends champions infinitely by their abilities."
        path="/game/ability"
      />
      <AbilitySpriteGame />
    </div>
  );
}
