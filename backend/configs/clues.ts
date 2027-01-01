// The texts in frontend/src/components/games/components/ui/HowToPlay.tsx repeat these numbers.
const clueConfig = {
  champion: {
    // Ability clue unlocks after N guesses
    abilityClueThreshold: 5,

    // Splash art clue unlocks after N guesses
    splashClueThreshold: 12,
  },
  ability: {
    // Splash art clue unlocks after N guesses
    splashClueThreshold: 8,
  },
  splash: {
    // Ability clue unlocks after N guesses
    abilityClueThreshold: 8,
  },
};

// For a player in the help test who hasn't solved anything yet.
export const newPlayerClues = {
  abilityClueThreshold: 2,
  splashClueThreshold: 5,
};

export default clueConfig;
