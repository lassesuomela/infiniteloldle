import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { getBooleanFromLocalStorage } from "../utils/localStorage";

type State = {
  isHidden: boolean;
  // The newest entry read, so a rebuilt chat doesn't count old ones again.
  seen: { room: string; id: number };
};

const initialState: State = {
  isHidden: getBooleanFromLocalStorage("isChatHidden"),
  seen: { room: "", id: 0 },
};

const slice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    setChatHidden: (state, action: PayloadAction<boolean>) => {
      state.isHidden = action.payload;
    },
    markChatSeen: (state, action: PayloadAction<State["seen"]>) => {
      state.seen = action.payload;
    },
  },
});

export const { setChatHidden, markChatSeen } = slice.actions;
export default slice.reducer;
