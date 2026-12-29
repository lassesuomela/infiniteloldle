import { useState } from "react";
import Modal from "react-bootstrap/Modal";
import { Tooltip } from "react-tooltip";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { toggleColorBlind } from "../../store/colorBlindSlice";
import { toggleHideResource as toggleHideResourceAction } from "../../store/hideResourceSlice";
import { toggleMonochrome as toggleMonochromeAction } from "../../store/monochromeSlice";
import { toggleRandomRotate as toggleRandomRotateAction } from "../../store/randomRotateSlice";

// A room's rules come from its host, so there only the display setting stays.
export default function Modifications({
  isOnlyColorBlind = false,
}: {
  isOnlyColorBlind?: boolean;
}) {
  const [isShown, setIsShown] = useState(false);

  /*   const blurMode = useAppSelector((state) => state.blurModeReducer.blurMode);*/
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  const hideResource = useAppSelector(
    (state) => state.hideResourceReducer.hideResource,
  );
  const isMonochrome = useAppSelector(
    (state) => state.monochromeReducer.isMonochrome,
  );
  const randomRotate = useAppSelector(
    (state) => state.randomRotateReducer.randomRotate,
  );
  const dispatch = useAppDispatch();
  const toggleColorBlindMode = () => {
    dispatch(toggleColorBlind());
    localStorage.setItem("isColorBlindMode", String(!isColorBlindMode));
  };
  const toggleHideResource = () => {
    dispatch(toggleHideResourceAction());
    localStorage.setItem("hideResource", String(!hideResource));
  };
  /* const changeBlurMode = (mode: "default" | "blocky") => {
    dispatch(mode === "default" ? setDefaultBlur() : setBlockyBlur());
    localStorage.setItem("blurMode", mode);
  }; */
  const toggleMonochrome = () => {
    dispatch(toggleMonochromeAction());
    localStorage.setItem("isMonochrome", String(!isMonochrome));
  };
  const toggleRandomRotate = () => {
    dispatch(toggleRandomRotateAction());
    localStorage.setItem("randomRotate", String(!randomRotate));
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsShown(!isShown)}
        className="btn btn-dark darkBtn p-2 pb-0 ps-3 pe-3"
        aria-label="Modifications"
        data-tooltip-id="modifications-tooltip"
        data-tooltip-content="Modifications"
      >
        <span className="material-symbols-outlined">build</span>
      </button>
      <Tooltip id="modifications-tooltip" />

      <Modal
        show={isShown}
        onHide={() => setIsShown(!isShown)}
        size="lg"
        centered
        className="transparentModal"
        id="modificationsModal"
      >
        <Modal.Body>
          <div className="container d-flex justify-content-center px-4 px-sm-5">
            <div className="card text-center">
              <Modal.Header
                closeButton
                className="btn-close-white"
              ></Modal.Header>
              <div className="wrapper">
                <h3 className="pb-4">Modifications</h3>

                {/*
                <h5>Blur mode</h5>
                <div className="pt-2 pb-4 d-flex justify-content-center gap-2">
                <button type="button"
                className={
                  blurMode === "default"
                  ? "btn btn-dark"
                  : "btn btn-outline-dark"
                  }
                  onClick={() => changeBlurMode("default")}
                  data-tooltip-id="blur-tooltip"
                  data-tooltip-content="Change blur mode of splash art, item and legacy item to be default"
                  >
                  Default
                  <Tooltip id="blur-tooltip" />
                  </button>
                  <button type="button"
                  className={
                    blurMode === "blocky"
                    ? "btn btn-dark"
                    : "btn btn-outline-dark"
                    }
                    onClick={() => changeBlurMode("blocky")}
                    data-tooltip-id="blur-tooltip"
                    data-tooltip-content="Change blur mode of splash art, item and legacy item to be pixelated"
                    >
                    Blocky
                    <Tooltip id="blur-tooltip" />
                    </button>
                    </div>
                    */}
                {!isOnlyColorBlind && (
                  <>
                    <h5>Difficulty</h5>
                    <div className="pt-2 pb-4 d-flex flex-wrap justify-content-center gap-2">
                      <button
                        type="button"
                        className={
                          isMonochrome ? "btn btn-dark" : "btn btn-outline-dark"
                        }
                        onClick={() => toggleMonochrome()}
                        data-tooltip-id="monochrome-tooltip"
                        data-tooltip-content="Splash art, item and legacy item games icons are black and white"
                      >
                        Monochrome
                      </button>
                      <Tooltip id="monochrome-tooltip" />
                      <button
                        type="button"
                        className={
                          randomRotate ? "btn btn-dark" : "btn btn-outline-dark"
                        }
                        onClick={() => toggleRandomRotate()}
                        data-tooltip-id="rotate-tooltip"
                        data-tooltip-content="Splash art, item and legacy item games icons are rotated"
                      >
                        Rotate
                      </button>
                      <Tooltip id="rotate-tooltip" />
                      <button
                        type="button"
                        className={
                          hideResource ? "btn btn-dark" : "btn btn-outline-dark"
                        }
                        onClick={() => toggleHideResource()}
                        data-tooltip-id="resource-tooltip"
                        data-tooltip-content="Champions game resource is limited to mana or manaless"
                      >
                        Simplify resource
                      </button>
                      <Tooltip id="resource-tooltip" />
                    </div>
                  </>
                )}
                <div className="pt-2 pb-3">
                  <h5>Colorblind mode</h5>
                  <button
                    type="button"
                    className={
                      isColorBlindMode ? "btn btn-dark" : "btn btn-outline-dark"
                    }
                    onClick={toggleColorBlindMode}
                    data-tooltip-id="cb-tooltip"
                    data-tooltip-content="Toggle colorblind mode to help differientiate colors"
                  >
                    {isColorBlindMode ? "On" : "Off"}
                  </button>
                  <Tooltip id="cb-tooltip" />
                </div>
              </div>
            </div>
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
}
