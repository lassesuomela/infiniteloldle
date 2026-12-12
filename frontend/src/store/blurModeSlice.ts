import { createSlice } from "@reduxjs/toolkit";

type BlurMode = "default" | "blocky";
type State = { blurMode: BlurMode };

const stored = localStorage.getItem("blurMode");

const initialState: State = {
  blurMode: stored === "blocky" ? "blocky" : "default",
};

const slice = createSlice({
  name: "blurMode",
  initialState,
  reducers: {
    setDefaultBlur: (state) => {
      state.blurMode = "default";
    },
    setBlockyBlur: (state) => {
      state.blurMode = "blocky";
    },
  },
});

export const { setDefaultBlur, setBlockyBlur } = slice.actions;
export default slice.reducer;
