import PageMeta from "../components/layout/PageMeta";
import SplashArtGame from "../components/games/SplashArtGame";

export default function Splash() {
  return (
    <div>
      <PageMeta
        title="Infinite LoLdle - Guessing splash art game"
        description="Infiniteloldle.com - Guess League of Legends champions infinitely by their splash arts."
        path="/game/splash"
      />
      <SplashArtGame />
    </div>
  );
}
