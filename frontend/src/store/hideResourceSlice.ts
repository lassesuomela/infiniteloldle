import { createSlice } from "@reduxjs/toolkit";
import { getBooleanFromLocalStorage } from "../utils/localStorage";

type State = { hideResource: boolean };

const initialState: State = {
  hideResource: getBooleanFromLocalStorage("hideResource"),
};

const slice = createSlice({
  name: "hideResource",
  initialState,
  reducers: {
    toggleHideResource: (state) => {
      state.hideResource = !state.hideResource;
    },
  },
});

export const { toggleHideResource } = slice.actions;
export default slice.reducer;
