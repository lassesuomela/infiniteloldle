import { createSlice } from "@reduxjs/toolkit";

type State = { blurMode: string };

const initialState: State = {
  blurMode: localStorage.getItem("blurMode") ?? "default",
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
