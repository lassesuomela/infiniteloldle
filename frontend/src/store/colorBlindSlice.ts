import { createSlice } from "@reduxjs/toolkit";
import { getBooleanFromLocalStorage } from "../utils/localStorage";

type State = { isColorBlindMode: boolean };

const initialState: State = {
  isColorBlindMode: getBooleanFromLocalStorage("isColorBlindMode"),
};

const slice = createSlice({
  name: "colorBlind",
  initialState,
  reducers: {
    toggleColorBlind: (state) => {
      state.isColorBlindMode = !state.isColorBlindMode;
    },
  },
});

export const { toggleColorBlind } = slice.actions;
export default slice.reducer;
