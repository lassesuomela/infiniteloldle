import "./styles/Game.css";
import "./styles/Main.css";

import * as Sentry from "@sentry/react";
import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
Sentry.init({
  dsn: "https://e42b9037954c7284ab059e22848fa3fa@o4506107190575104.ingest.us.sentry.io/4510851852402688",
  sendDefaultPii: false,
});

import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import setupAxiosInterceptors from "./utils/axiosInterceptor";

import Footer from "./components/layout/Footer";
import Game from "./components/games/Game";
import Header from "./components/layout/Header";
import About from "./views/About";
import Item from "./views/Item";
import Legal from "./views/Legal";
import MyStats from "./views/MyStats";
import OldItem from "./views/OldItem";
import Scoreboard from "./views/Scoreboard";
import Splash from "./views/Splash";
import Stats from "./views/Stats";
import Versus from "./views/Versus";

import { Provider } from "react-redux";
import store from "./store/store";
import Ability from "./views/Ability";

function App() {
  const [isInRoom, setIsInRoom] = useState(false);

  useEffect(() => {
    const eject = setupAxiosInterceptors();
    return eject;
  }, []);

  return (
    <Provider store={store}>
      <div className={isInRoom ? "app app--room" : "app"}>
        {!isInRoom && <Header />}
        <div className={isInRoom ? "app__page" : "container"}>
          <Routes>
            <Route path="/" element={<Game />} />
            <Route path="/game/splash" element={<Splash />} />
            <Route path="/game/ability" element={<Ability />} />
            <Route path="/game/item" element={<Item />} />
            <Route path="/game/item/legacy" element={<OldItem />} />
            {/* One route for both, so dropping the code doesn't remount the room. */}
            <Route
              path="/game/versus/:code?"
              element={<Versus onRoomChange={setIsInRoom} />}
            />
            <Route path="/leaderboard" element={<Scoreboard />} />
            <Route path="/legal" element={<Legal />} />
            <Route path="/about" element={<About />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/stats/me" element={<MyStats />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </div>
        <Footer isFixed={!isInRoom} />
      </div>
      <ToastContainer position="bottom-right" theme="dark" newestOnTop />
    </Provider>
  );
}

export default App;
