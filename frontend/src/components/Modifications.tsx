import { useState } from "react";
import Modal from "react-bootstrap/Modal";
import { Tooltip } from "react-tooltip";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { toggleColorBlind } from "../store/colorBlindSlice";
import { toggleHideResource as toggleHideResourceAction } from "../store/hideResourceSlice";
import { toggleMonochrome as toggleMonochromeAction } from "../store/monochromeSlice";
import { toggleRandomRotate as toggleRandomRotateAction } from "../store/randomRotateSlice";

export default function Modifications() {
  const [isShown, setIsShown] = useState(false);

  /*   const blurMode = useSelector((state) => state.blurModeReducer.blurMode);*/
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
  /* const changeBlurMode = (type) => {
    dispatch({ type: type });
    localStorage.setItem(
      "blurMode",
      type === "DEFAULT_BLUR" ? "default" : "blocky"
    );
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
        onClick={() => setIsShown(!isShown)}
        className="btn btn-dark darkBtn p-2 pb-0 ps-3 pe-3"
        data-tooltip-id="modifications-tooltip"
        data-tooltip-content="Modifications"
      >
        <span className="material-symbols-outlined">build</span>
        <Tooltip id="modifications-tooltip" />
      </button>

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
                <button
                className={
                  blurMode === "default"
                  ? "btn btn-dark"
                  : "btn btn-outline-dark"
                  }
                  onClick={() => changeBlurMode("DEFAULT_BLUR")}
                  data-tooltip-id="blur-tooltip"
                  data-tooltip-content="Change blur mode of splash art, item and legacy item to be default"
                  >
                  Default
                  <Tooltip id="blur-tooltip" />
                  </button>
                  <button
                  className={
                    blurMode === "blocky"
                    ? "btn btn-dark"
                    : "btn btn-outline-dark"
                    }
                    onClick={() => changeBlurMode("BLOCKY_BLUR")}
                    data-tooltip-id="blur-tooltip"
                    data-tooltip-content="Change blur mode of splash art, item and legacy item to be pixelated"
                    >
                    Blocky
                    <Tooltip id="blur-tooltip" />
                    </button>
                    </div>
                    */}
                <h5>Difficulty</h5>
                <div className="pt-2 pb-4 d-flex justify-content-center gap-2">
                  <button
                    className={
                      isMonochrome ? "btn btn-dark" : "btn btn-outline-dark"
                    }
                    onClick={() => toggleMonochrome()}
                    data-tooltip-id="monochrome-tooltip"
                    data-tooltip-content="Splash art, item and legacy item games icons are black and white"
                  >
                    Monochrome
                    <Tooltip id="monochrome-tooltip" />
                  </button>
                  <button
                    className={
                      randomRotate ? "btn btn-dark" : "btn btn-outline-dark"
                    }
                    onClick={() => toggleRandomRotate()}
                    data-tooltip-id="rotate-tooltip"
                    data-tooltip-content="Splash art, item and legacy item games icons are rotated"
                  >
                    Rotate
                    <Tooltip id="rotate-tooltip" />
                  </button>
                  <button
                    className={
                      hideResource ? "btn btn-dark" : "btn btn-outline-dark"
                    }
                    onClick={() => toggleHideResource()}
                    data-tooltip-id="resource-tooltip"
                    data-tooltip-content="Champions game resource is limited to mana or manaless"
                  >
                    Simplify resource
                    <Tooltip id="resource-tooltip" />
                  </button>
                </div>
                <div className="pt-2 pb-3">
                  <h5>Colorblind mode</h5>
                  <button
                    className={
                      isColorBlindMode ? "btn btn-dark" : "btn btn-outline-dark"
                    }
                    onClick={toggleColorBlindMode}
                    data-tooltip-id="cb-tooltip"
                    data-tooltip-content="Toggle colorblind mode to help differientiate colors"
                  >
                    {isColorBlindMode ? "On" : "Off"}
                    <Tooltip id="cb-tooltip" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
}
