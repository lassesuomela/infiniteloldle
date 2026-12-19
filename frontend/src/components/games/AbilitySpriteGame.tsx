import axios from "axios";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LazyLoadImage } from "react-lazy-load-image-component";
import Select from "react-select";
import Config from "../../configs/config";
import { useAppSelector } from "../../store/hooks";
import type {
  ChampionsResponse,
  AbilityGuessResponse,
  AbilitySpriteResponse,
} from "../../types/api";
import { Reroll } from "../../utils/reroll";
import {
  saveFirstTries,
  saveGamesPlayed,
  saveTries,
} from "../../utils/saveStats";
import {
  addToAbilityGuessHistory,
  clearAbilityHistory,
  getAbilityGuessHistory,
} from "../history";
import type { ChampionResult } from "../history";
import { type ChampionOption, toChampionOptions } from "./championOptions";
import ChampionImg from "./components/ChampionImg";
import ClueBox from "./components/ClueBox";
import Victory from "./components/Victory";
import {
  customFilterOptionChamps,
  SelectStyles,
  SelectTheme,
} from "./styles/selectStyles";

export default function AbilityGuessingGame() {
  const [validGuesses, setValidGuesses] = useState<ChampionOption[]>([]);
  const [champions, setChampions] = useState<ChampionResult[]>([]);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [currentGuess, setGuess] = useState("");
  const [correctGuess, setCorrectGuess] = useState(false);
  const [sprite, setSprite] = useState("");
  const [guessCount, setGuessCount] = useState(0);
  const [clueBoxKey, setClueBoxKey] = useState(0);

  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );

  const isMonochrome = useAppSelector(
    (state) => state.monochromeReducer.isMonochrome,
  );

  const randomRotate = useAppSelector(
    (state) => state.randomRotateReducer.randomRotate,
  );

  useEffect(() => {
    FetchChampions();
    fetchAbilityImage();
    setHistory();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setHistory = () => {
    const history = getAbilityGuessHistory().reverse();

    if (history.length > 0) {
      setChampions(history);
      setGuesses(history.map((item) => item.name));
      setGuessCount(history.length);
    }
  };

  const FetchChampions = () => {
    axios
      .get<ChampionsResponse>(Config.url + "/champions")
      .then((response) => {
        if (response.data.status === "success") {
          setValidGuesses(
            toChampionOptions(
              response.data.champions,
              getAbilityGuessHistory().map((champ) => champ.key),
            ),
          );
        }
      })
      .catch((error) => {
        console.log(error);
      });
  };

  const fetchAbilityImage = () => {
    axios
      .get<AbilitySpriteResponse>(Config.url + "/ability", {
        headers: { authorization: "Bearer " + localStorage.getItem("token") },
      })
      .then((response) => {
        if (response.data.status === "success") {
          if (response.data.result) {
            setSprite(response.data.result);
          }
        }
      })
      .catch((error) => {
        console.log(error);
      });
  };

  const guess = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!currentGuess) {
      return;
    }

    if (guesses.indexOf(currentGuess) !== -1) {
      return;
    }

    setValidGuesses(validGuesses.filter((item) => item.label !== currentGuess));
    setGuesses((previous) => [...previous, currentGuess]);

    axios
      .post<AbilityGuessResponse>(
        Config.url + "/ability",
        { guess: currentGuess },
        {
          headers: { authorization: "Bearer " + localStorage.getItem("token") },
        },
      )
      .then((response) => {
        if (response.data.status !== "success") {
          return;
        }
        saveTries(1);

        const isCorrect = response.data.correctGuess;
        const key = response.data.championKey ?? "";
        const name = response.data.name ?? "";
        setGuessCount(response.data.guessCount);

        setChampions((previous) => [{ key, isCorrect, name }, ...previous]);
        addToAbilityGuessHistory({ key, isCorrect, name });

        const abilityImgEl = document.getElementById("abilityImg");

        if (isCorrect) {
          if (guesses.length === 0) {
            saveFirstTries();
          }
          saveGamesPlayed();
          setCorrectGuess(true);
          clearAbilityHistory();

          if (abilityImgEl) abilityImgEl.style.filter = "";
        } else {
          applyBlur(guesses.length + 1);
        }
      })
      .catch((error) => {
        console.log(error);
        setChampions([]);
      });
  };

  const applyBlur = useCallback(
    (_guessCount: number) => {
      const abilityImgEl = document.getElementById("abilityImg");
      if (!abilityImgEl) return;

      const initialBlur = 1.0;
      let blurVal = initialBlur;

      for (let i = 0; i < _guessCount; i++) {
        blurVal -= blurVal * 0.4;
      }

      abilityImgEl.style.filter = `blur(${blurVal.toFixed(3)}em) ${
        isMonochrome ? "grayscale(1)" : ""
      }`;
    },
    [isMonochrome],
  );

  useEffect(() => {
    if (sprite) {
      applyBlur(guesses.length);
    }
  }, [sprite, guesses, isMonochrome, applyBlur]);

  const restart = () => {
    setTimeout(() => applyBlur(0), 0);

    fetchAbilityImage();
    FetchChampions();

    setGuesses([]);
    setChampions([]);
    setGuess("");
    setCorrectGuess(false);
    setGuessCount(0);
    setClueBoxKey((prev) => prev + 1);
  };

  const handleReroll = () => {
    clearAbilityHistory();
    setGuesses([]);
    setChampions([]);
    Reroll("ability");
  };

  return (
    <div className="container main pt-4 pb-5 mb-5">
      <h3 className="text-center pb-3">Whose ability is this?</h3>

      <div
        className="container d-flex justify-content-center shadow"
        id="itemContainer"
      >
        <img
          src={`data:image/webp;base64,${sprite}`}
          style={{
            filter: `${isMonochrome ? "grayscale(1)" : ""}`,
            transform: `${randomRotate ? "rotate(180deg)" : ""}`,
          }}
          className="rounded p-4"
          id="abilityImg"
          alt="Ability to guess"
          draggable="false"
        />
      </div>

      <div className="d-flex justify-content-center mt-4 pt-3 mb-3">
        <form
          className="form-control row g-3 mb-2"
          onSubmit={guess}
          id="guess-form"
        >
          <Select<ChampionOption>
            className="select"
            options={validGuesses}
            onChange={(selectedOption) => {
              if (selectedOption) setGuess(selectedOption.value);
            }}
            isDisabled={correctGuess}
            styles={SelectStyles}
            placeholder="Type champion name"
            filterOption={customFilterOptionChamps}
            formatOptionLabel={(data) => (
              <div className="select-option">
                <LazyLoadImage
                  src={"/40_40/champions/" + data.image + ".webp"}
                  alt="Champion icon"
                  threshold={200}
                />
                <span>{data.label}</span>
              </div>
            )}
            theme={SelectTheme}
          />

          <div className="d-flex justify-content-evenly">
            {correctGuess ? (
              <button
                type="button"
                className="btn btn-outline-dark mb-3 mt-1 min-vw-25"
                onClick={restart}
              >
                Next
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-dark mb-3 mt-1 min-vw-25"
              >
                Guess
              </button>
            )}
            {!correctGuess && guesses.length >= 15 ? (
              <button
                type="button"
                className="btn btn-outline-dark mb-3 mt-1 min-vw-25"
                onClick={handleReroll}
              >
                Reroll
              </button>
            ) : (
              ""
            )}
          </div>
        </form>
      </div>

      <ClueBox
        key={clueBoxKey}
        guessCount={guessCount}
        gameType="ability"
        clueEndpoints={[
          {
            endpoint: "/clue/ability/splash",
            type: "splash",
            label: "Splash Clue",
            thresholdKey: "splashClueThreshold",
          },
        ]}
      />

      <div id="championsImgs" className="container">
        {champions.map((champ) => (
          <ChampionImg
            key={champ.key}
            championKey={champ.key}
            isCorrect={champ.isCorrect}
            isColorBlindMode={isColorBlindMode}
            name={champ.name}
          />
        ))}
      </div>

      {correctGuess ? (
        <Victory
          championKey={champions[0]?.key ?? ""}
          champion={currentGuess}
          tries={guessCount}
        />
      ) : (
        ""
      )}
    </div>
  );
}
