type DayEntry = { value: number };
type StatsByDay = Record<string, DayEntry>;

function saveStats(key: string, data: StatsByDay | undefined) {
  const today = new Date().toISOString().slice(0, 10);

  if (localStorage.getItem(key) !== null) {
    // If the key already exists, update the data
    localStorage.setItem(key, JSON.stringify(data));
  } else {
    // If the key does not exist, create a new entry
    const dataToStore = { value: 1 };
    const newData = { [today]: dataToStore };
    localStorage.setItem(key, JSON.stringify(newData));
  }
}

function saveGamesPlayed() {
  const key = "gamesPlayed";
  const today = new Date().toISOString().slice(0, 10);
  let existingData: StatsByDay | undefined;
  if (localStorage.getItem(key)) {
    existingData = JSON.parse(
      localStorage.getItem(key) as string,
    ) as StatsByDay;
    const dataToStore = {
      value: existingData[today] ? (existingData[today].value += 1) : 0,
    };
    existingData[today] = dataToStore;
  }
  saveStats(key, existingData);
}

function saveTries(tries: number) {
  const key = "triesPerDay";
  const today = new Date().toISOString().slice(0, 10);
  let existingData: StatsByDay | undefined;
  if (localStorage.getItem(key)) {
    existingData = JSON.parse(
      localStorage.getItem(key) as string,
    ) as StatsByDay;
    const dataToStore = {
      value: existingData[today] ? existingData[today].value + tries : tries,
    };
    existingData[today] = dataToStore;
  }
  saveStats(key, existingData);
}

function saveFirstTries() {
  const key = "firstTriesPerDay";
  const today = new Date().toISOString().slice(0, 10);
  let existingData: StatsByDay | undefined;
  if (localStorage.getItem(key)) {
    existingData = JSON.parse(
      localStorage.getItem(key) as string,
    ) as StatsByDay;
    const dataToStore = {
      value: existingData[today] ? existingData[today].value + 1 : 1,
    };
    existingData[today] = dataToStore;
  }
  saveStats(key, existingData);
}

function saveScore(score: number) {
  const key = "scorePerDay";
  const today = new Date().toISOString().slice(0, 10);
  let existingData: StatsByDay | undefined;
  if (localStorage.getItem(key)) {
    existingData = JSON.parse(
      localStorage.getItem(key) as string,
    ) as StatsByDay;
    const dataToStore = {
      value: score,
    };
    existingData[today] = dataToStore;
  }
  saveStats(key, existingData);
}

function initValues() {
  const keys = [
    "scorePerDay",
    "firstTriesPerDay",
    "triesPerDay",
    "gamesPlayed",
  ];

  const today = new Date().toISOString().slice(0, 10);
  const defaultData = {
    value: 0,
  };
  const newData = { [today]: defaultData };

  for (const key of keys) {
    const stored = localStorage.getItem(key);
    if (stored === null) {
      localStorage.setItem(key, JSON.stringify(newData));
      continue;
    }

    const existingData = JSON.parse(stored) as StatsByDay;

    if (existingData[today] === undefined) {
      existingData[today] = defaultData;
      localStorage.setItem(key, JSON.stringify(existingData));
    }
  }
}

export {
  saveStats,
  saveGamesPlayed,
  saveTries,
  saveFirstTries,
  saveScore,
  initValues,
};
