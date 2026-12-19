import api from "./api";
import type { MessageResponse } from "../types/api";

type RerollType = "ability" | "champion" | "splash" | "item" | "oldItem";

const Reroll = (type: RerollType) => {
  api
    .put<MessageResponse>("/user/" + type, {})
    .then((response) => {
      if (response.data.status === "success") {
        window.location.reload();
      }
    })
    .catch((error) => {
      console.log(error);
    });
};

export { Reroll };
export type { RerollType };
