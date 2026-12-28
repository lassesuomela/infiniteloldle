import { configureStore } from "@reduxjs/toolkit";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { Provider } from "react-redux";
import blurModeReducer from "../../store/blurModeSlice";
import chatReducer from "../../store/chatSlice";
import colorBlindReducer from "../../store/colorBlindSlice";
import hideResourceReducer from "../../store/hideResourceSlice";
import monochromeReducer from "../../store/monochromeSlice";
import randomRotateReducer from "../../store/randomRotateSlice";

export const createTestStore = () =>
  configureStore({
    reducer: {
      colorBlindReducer,
      blurModeReducer,
      chatReducer,
      hideResourceReducer,
      monochromeReducer,
      randomRotateReducer,
    },
  });

export const renderWithStore = (
  ui: ReactElement,
  store = createTestStore(),
) => {
  return render(<Provider store={store}>{ui}</Provider>);
};
