import { Link } from "react-router-dom";
import { Tooltip } from "react-tooltip";
import Modifications from "./Modifications";
import Settings from "./Settings";

export default function Header() {
  return (
    <nav className="navbar navbar-expand-lg navbar-dark mb-5">
      <div className="container-fluid">
        <img src={"/favicon.webp"} className="m-2" alt="Logo" />
        <Link className="navbar-brand" to="/">
          Infinite LoLdle
        </Link>

        <button
          className="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#navbarNav"
          aria-controls="navbarNav"
          aria-expanded="false"
          aria-label="Toggle navigation"
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        <div className="collapse navbar-collapse" id="navbarNav">
          <ul className="navbar-nav">
            <li className="nav-item">
              <Link className="nav-link" to="/">
                Champions
              </Link>
            </li>

            <li className="nav-item">
              <Link className="nav-link" to="/game/splash">
                Splash
              </Link>
            </li>

            <li className="nav-item">
              <Link className="nav-link" to="/game/ability">
                Ability
              </Link>
            </li>

            <li className="nav-item">
              <Link className="nav-link" to="/game/item">
                Item
              </Link>
            </li>

            <li className="nav-item">
              <Link className="nav-link" to="/game/item/legacy">
                Legacy item
              </Link>
            </li>

            <li className="nav-item">
              <Link className="nav-link" to="leaderboard">
                Leaderboard
              </Link>
            </li>
          </ul>
          <ul className="navbar-nav ms-auto">
            <div className="d-flex justify-content-start">
              <button
                type="button"
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="about-tooltip"
                data-tooltip-content="About"
                aria-label="About"
              >
                <li className="nav-item">
                  <Link className="nav-link" aria-label="About" to="about">
                    <span className="material-symbols-outlined">help</span>
                  </Link>
                </li>
              </button>
              <Tooltip id="about-tooltip" />
              <button
                type="button"
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="legal-tooltip"
                data-tooltip-content="Legal"
                aria-label="Legal"
              >
                <li className="nav-item">
                  <Link className="nav-link" aria-label="Legal" to="legal">
                    <span className="material-symbols-outlined">gavel</span>
                  </Link>
                </li>
              </button>
              <Tooltip id="legal-tooltip" />
              <button
                type="button"
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="stats-tooltip"
                data-tooltip-content="My stats"
                aria-label="My stats"
              >
                <li className="nav-item">
                  <Link
                    className="nav-link"
                    aria-label="My stats"
                    to="stats/me"
                  >
                    <span className="material-symbols-outlined">trophy</span>
                  </Link>
                </li>
              </button>
              <Tooltip id="stats-tooltip" />
              <button
                type="button"
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="data-tooltip"
                data-tooltip-content="Global statistics"
                aria-label="Global statistics"
              >
                <li className="nav-item">
                  <Link
                    className="nav-link"
                    aria-label="Global statistics"
                    to="stats"
                  >
                    <span className="material-symbols-outlined">
                      monitoring
                    </span>
                  </Link>
                </li>
              </button>
              <Tooltip id="data-tooltip" />
              <Modifications />
              <Settings />
            </div>
          </ul>
        </div>
      </div>
    </nav>
  );
}
