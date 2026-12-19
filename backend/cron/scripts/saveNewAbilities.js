const ddragon = require("./utils/ddragon");

void (async () => {
  const code = await ddragon.saveNewAbilities();
  process.exit(code === 1 ? 1 : 0);
})();
