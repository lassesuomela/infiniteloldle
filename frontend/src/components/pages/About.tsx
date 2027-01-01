import { useAppSelector } from "../../store/hooks";
import { Link } from "react-router-dom";
import CopyButton from "../CopyButton";

export default function About() {
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  return (
    <div id="about">
      <h2 className="h3">Inspiration</h2>
      <p>
        This site is inspired by{" "}
        <a href="https://loldle.net" target="_blank" rel="noreferrer">
          loldle.net
        </a>
        , a game where you have to guess League of Legends champions daily.
      </p>
      <h2 className="h3">How to play</h2>

      <p>
        The quickest way to learn is{" "}
        <Link to="/?tutorial=1">a one-round tutorial</Link>.
      </p>

      <p>
        After you have created your nickname, you will be assigned a champion
        that you are trying to guess.
      </p>
      <p>
        In the text box you can start typing your champions name and press enter
        or click the champion you want, to select it as your guess. After that
        click Guess button to send your guess.
      </p>
      <p>
        If your guess was actually correct or not will be determined by the
        colors below.
      </p>

      <p>
        After you guess correctly, the champion will be removed from your
        champion pool and you will not get the same champion again. Only after
        you have guessed every single champion will your champion pool reset.
      </p>

      <h3 className="h4 pb-3">Meaning of the colors</h3>

      <div className="d-flex pb-2 align-items-center">
        <div className={`demo ${isColorBlindMode ? "cb-" : ""}correct`}></div>
        <p className="my-auto mx-auto">Correct guess</p>
      </div>

      <div className="d-flex pb-2 align-items-center">
        <div
          className={`demo ${isColorBlindMode ? "cb-" : ""}incorrect-greater`}
        ></div>
        <p className="my-auto mx-auto">Correct value is higher (▲)</p>
      </div>

      <div className="d-flex pb-2 align-items-center">
        <div className={`demo ${isColorBlindMode ? "cb-" : ""}partial`}></div>
        <p className="my-auto mx-auto">Value is partially correct</p>
      </div>

      <div className="d-flex pb-2 align-items-center">
        <div
          className={`demo ${isColorBlindMode ? "cb-" : ""}incorrect-less`}
        ></div>
        <p className="my-auto mx-auto">Correct value is lower (▼)</p>
      </div>

      <div className="d-flex">
        <div className={`demo ${isColorBlindMode ? "cb-" : ""}incorrect`}></div>
        <p className="my-auto mx-auto">Incorrect guess</p>
      </div>

      <h3 className="h4 pb-3 pt-4">Scoring system</h3>

      <p>
        You will be rewarded one point for each correct guess you make. After
        you have guessed every single champion in the game your prestige will
        increase. After that your champion pool is reset and every single
        champion in the game will be available in your champion pool.
      </p>

      <h3 className="h4 pb-3 pt-4">Contact Us</h3>
      <p>
        If you want to contact us regarding this site. You can do that by
        sending email to <strong>infiniteloldle@gmail.com</strong>.{" "}
        <CopyButton text="infiniteloldle@gmail.com" className="btn btn-dark" />
      </p>
    </div>
  );
}
