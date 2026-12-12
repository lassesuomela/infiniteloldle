import NodeCache from "node-cache";
const cache = new NodeCache({ stdTTL: 60, checkperiod: 30 });

const getCache = (key: string) => {
  return cache.get(key);
};

const getTtl = (key: string) => {
  return cache.getTtl(key);
};

const checkCache = (key: string) => {
  return cache.has(key);
};

const saveCache = (key: string, value: unknown) => {
  cache.set(key, value);
};

const deleteCache = (key: string) => {
  cache.del(key);
};

const changeTTL = (key: string, ttl: number) => {
  cache.ttl(key, ttl);
};

const getStats = () => {
  return cache.getStats();
};

export {
  getTtl,
  changeTTL,
  getCache,
  checkCache,
  saveCache,
  deleteCache,
  getStats,
};
