import { createSlice } from "@reduxjs/toolkit";
import { getBooleanFromLocalStorage } from "../utils/localStorage";

type State = { randomRotate: boolean };

const initialState: State = {
  randomRotate: getBooleanFromLocalStorage("randomRotate"),
};

const slice = createSlice({
  name: "randomRotate",
  initialState,
  reducers: {
    toggleRandomRotate: (state) => {
      state.randomRotate = !state.randomRotate;
    },
  },
});

export const { toggleRandomRotate } = slice.actions;
export default slice.reducer;
