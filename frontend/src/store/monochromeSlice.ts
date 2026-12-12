import { createSlice } from "@reduxjs/toolkit";
import { getBooleanFromLocalStorage } from "../utils/localStorage";

type State = { isMonochrome: boolean };

const initialState: State = {
  isMonochrome: getBooleanFromLocalStorage("isMonochrome"),
};

const slice = createSlice({
  name: "monochrome",
  initialState,
  reducers: {
    toggleMonochrome: (state) => {
      state.isMonochrome = !state.isMonochrome;
    },
  },
});

export const { toggleMonochrome } = slice.actions;
export default slice.reducer;
