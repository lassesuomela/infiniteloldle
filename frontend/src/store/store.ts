import { configureStore } from "@reduxjs/toolkit";
import blurModeReducer from "./blurModeSlice";
import chatReducer from "./chatSlice";
import colorBlindReducer from "./colorBlindSlice";
import hideResourceReducer from "./hideResourceSlice";
import monochromeReducer from "./monochromeSlice";
import randomRotateReducer from "./randomRotateSlice";

const store = configureStore({
  reducer: {
    colorBlindReducer,
    blurModeReducer,
    chatReducer,
    hideResourceReducer,
    monochromeReducer,
    randomRotateReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
