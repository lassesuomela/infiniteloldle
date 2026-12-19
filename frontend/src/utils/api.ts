import axios from "axios";
import Config from "../configs/config";

const api = axios.create({ baseURL: Config.url });

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token && !config.headers.has("Authorization")) {
      config.headers.set("Authorization", `Bearer ${token}`);
    }
    return config;
  },
  null,
  // Otherwise axios reads the token a tick after the call, when it may already have changed.
  { synchronous: true },
);

export default api;
