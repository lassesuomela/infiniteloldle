import axios from "axios";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Select from "react-select";
import Config from "../../configs/config";
import { useAppSelector } from "../../store/hooks";
import type {
  ItemsResponse,
  OldItemGuessResponse,
  OldItemSpriteResponse,
} from "../../types/api";
import { Reroll } from "../../utils/reroll";
import {
  saveFirstTries,
  saveGamesPlayed,
  saveTries,
} from "../../utils/saveStats";
import {
  addToOldItemGuessHistory,
  clearOldItemHistory,
  getOldItemGuessHistory,
} from "../history";
import ItemImg from "./components/ItemImg";
import Victory from "./components/Victory";
import {
  customFilterOptionItems,
  HoverSelectStyles,
  SelectTheme,
} from "./styles/selectStyles";

type GuessOption = { value: string; label: string };
type OldItemResult = ReturnType<typeof getOldItemGuessHistory>[number];

export default function OldItemGame() {
  const [validGuesses, setValidGuesses] = useState<GuessOption[]>([]);
  const [items, setItems] = useState<OldItemResult[]>([]);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [currentGuess, setGuess] = useState("");
  const [correctGuess, setCorrectGuess] = useState(false);
  const [sprite, setSprite] = useState("");
  const [guessCount, setGuessCount] = useState(0);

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
    FetchItems();
    FetchItemImage();
    SetHistory();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const SetHistory = () => {
    const history = getOldItemGuessHistory().reverse();

    if (history.length > 0) {
      setItems(history);
      setGuesses(history.map((item) => item.name));
    }
  };

  const FetchItems = () => {
    axios
      .get<ItemsResponse>(Config.url + "/oldItems")
      .then((response) => {
        if (response.data.status === "success") {
          const data = response.data.items;
          data.sort((a, b) => a.value.localeCompare(b.value));

          // Remove already guessed items from valid guesses
          const guessHistoryNames = new Set(
            getOldItemGuessHistory().map(
              (item) => item.name,
            ),
          );

          const transformedData = data
            .filter((item) => !guessHistoryNames.has(item.value))
            .map((champion) => ({
              value: champion.value,
              label: champion.value,
            }));

          setValidGuesses(transformedData);
        }
      })
      .catch((error) => {
        console.log(error);
      });
  };

  const ApplyBlur = useCallback(
    (_guessCount: number) => {
      const spriteImg = document.getElementById("spriteImg");
      if (!spriteImg) return;

      const initialBlur = 1.0;
      let blurVal = initialBlur;

      for (let i = 0; i < _guessCount; i++) {
        blurVal -= blurVal * 0.4;
      }

      spriteImg.style.filter = `blur(${blurVal.toFixed(3)}em) ${
        isMonochrome ? "grayscale(1)" : ""
      }`;
    },
    [isMonochrome],
  );

  useEffect(() => {
    if (sprite) {
      ApplyBlur(guesses.length);
    }
  }, [sprite, guesses, isMonochrome, ApplyBlur]);

  const FetchItemImage = () => {
    axios
      .get<OldItemSpriteResponse>(Config.url + "/oldItem", {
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

  const Guess = (e: FormEvent) => {
    e.preventDefault();

    if (!currentGuess) {
      return;
    }

    if (guesses.indexOf(currentGuess) !== -1) {
      return;
    }

    setValidGuesses(validGuesses.filter((item) => item.label !== currentGuess));
    setGuesses((guesses) => [...guesses, currentGuess]);

    axios
      .post<OldItemGuessResponse>(
        Config.url + "/oldItem",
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
        const itemId = response.data.itemId ?? "";
        const name = response.data.name;
        const currentGuessCount = response.data.guessCount;

        if (currentGuessCount !== undefined) {
          setGuessCount(currentGuessCount);
        }

        setItems((items) => [{ id: itemId, name, isCorrect }, ...items]);

        addToOldItemGuessHistory({ id: itemId, name, isCorrect });

        const spriteImg = document.getElementById("spriteImg");

        if (isCorrect) {
          if (guesses.length === 0) {
            saveFirstTries();
          }
          saveGamesPlayed();
          setCorrectGuess(true);
          if (spriteImg) spriteImg.style.filter = "";
          clearOldItemHistory();
        } else {
          ApplyBlur(guesses.length + 1);
        }
      })
      .catch((error) => {
        console.log(error);
        setItems([]);
      });
  };

  const Restart = () => {
    setTimeout(() => ApplyBlur(0), 0);

    FetchItemImage();
    FetchItems();

    setGuesses([]);
    setItems([]);
    setGuess("");
    setCorrectGuess(false);
    setGuessCount(0);

    clearOldItemHistory();
  };

  const HandleReroll = () => {
    clearOldItemHistory();
    setGuesses([]);
    setItems([]);
    Reroll("oldItem");
  };

  return (
    <div className="container main pt-4 pb-5 mb-5">
      <h3 className="text-center pb-3">Which legacy item is this?</h3>

      <div
        className="container d-flex justify-content-center shadow"
        id="itemContainer"
      >
        <img
          src={`data:image/webp;base64,${sprite}`}
          style={{
            transform: `${randomRotate ? "rotate(180deg)" : ""}`,
          }}
          className="rounded p-4"
          id="spriteImg"
          alt="Item sprite."
          draggable="false"
        />
      </div>

      <div className="d-flex justify-content-center mt-4 pt-3 mb-3">
        <form
          className="form-control row g-3 mb-2"
          onSubmit={Guess}
          id="guess-form"
        >
          <Select
            options={validGuesses}
            onChange={(selectedOption) => {
              if (selectedOption) setGuess(selectedOption.value);
            }}
            isDisabled={correctGuess}
            placeholder="Type items name"
            filterOption={customFilterOptionItems}
            styles={HoverSelectStyles}
            theme={SelectTheme}
            formatOptionLabel={(data) => (
              <div className="select-option">
                <span>{data.label}</span>
              </div>
            )}
          />

          <div className="d-flex justify-content-evenly">
            {correctGuess ? (
              <button
                className="btn btn-outline-dark mb-3 mt-1 min-vw-25"
                onClick={Restart}
              >
                Next
              </button>
            ) : (
              <button className="btn btn-dark mb-3 mt-1 min-vw-25">
                Guess
              </button>
            )}
            {!correctGuess && guesses.length >= 10 ? (
              <button
                className="btn btn-outline-dark mb-3 mt-1 min-vw-25"
                onClick={HandleReroll}
              >
                Reroll
              </button>
            ) : (
              ""
            )}
          </div>
        </form>
      </div>

      <div id="championsImgs" className="container">
        {items.map((item) => (
          <ItemImg
            key={item.id}
            itemId={item.id}
            name={item.name}
            isCorrect={item.isCorrect}
            path="/old_items/"
            isColorBlindMode={isColorBlindMode}
          />
        ))}
      </div>

      {correctGuess ? (
        <Victory
          championKey={items[0]?.id ?? ""}
          champion={currentGuess}
          tries={guessCount}
          isOldItem={true}
        />
      ) : (
        ""
      )}
    </div>
  );
}
