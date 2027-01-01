import { Link } from "react-router-dom";
import { Tooltip } from "react-tooltip";
import Modifications from "../settings/Modifications";
import Settings from "../settings/Settings";

export default function Header() {
  return (
    <nav className="navbar navbar-expand-lg navbar-dark mb-5">
      <div className="container-fluid">
        <img
          src="/favicon.webp"
          className="m-2"
          alt="Logo"
          width={64}
          height={64}
        />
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
              <Link className="nav-link" to="/game/versus">
                Versus
              </Link>
            </li>

            <li className="nav-item">
              <Link className="nav-link" to="leaderboard">
                Leaderboard
              </Link>
            </li>
          </ul>
          <ul className="navbar-nav ms-auto flex-row">
            <li className="nav-item d-flex">
              <Link
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="about-tooltip"
                data-tooltip-content="About"
                aria-label="About"
                to="about"
              >
                <div className="nav-link">
                  <span className="material-symbols-outlined">help</span>
                </div>
              </Link>
              <Tooltip id="about-tooltip" />
            </li>
            <li className="nav-item d-flex">
              <Link
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="legal-tooltip"
                data-tooltip-content="Legal"
                aria-label="Legal"
                to="legal"
              >
                <div className="nav-link">
                  <span className="material-symbols-outlined">gavel</span>
                </div>
              </Link>
              <Tooltip id="legal-tooltip" />
            </li>
            <li className="nav-item d-flex">
              <Link
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="stats-tooltip"
                data-tooltip-content="My stats"
                aria-label="My stats"
                to="stats/me"
              >
                <div className="nav-link">
                  <span className="material-symbols-outlined">trophy</span>
                </div>
              </Link>
              <Tooltip id="stats-tooltip" />
            </li>
            <li className="nav-item d-flex">
              <Link
                className="btn btn-dark darkBtn p-2 pb-0"
                data-tooltip-id="data-tooltip"
                data-tooltip-content="Global statistics"
                aria-label="Global statistics"
                to="stats"
              >
                <div className="nav-link">
                  <span className="material-symbols-outlined">monitoring</span>
                </div>
              </Link>
              <Tooltip id="data-tooltip" />
            </li>
            <li className="nav-item d-flex">
              <Modifications />
            </li>
            <li className="nav-item d-flex">
              <Settings />
            </li>
          </ul>
        </div>
      </div>
    </nav>
  );
}
