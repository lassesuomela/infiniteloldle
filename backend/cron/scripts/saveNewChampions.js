const ddragon = require("./utils/ddragon");

void (async () => {
  const code = await ddragon.saveNewChampions();
  process.exit(code === 1 ? 1 : 0);
})();
