import axios from "axios";
import Config from "../configs/config";
import type { MessageResponse } from "../types/api";

type RerollType = "ability" | "champion" | "splash" | "item" | "oldItem";

const Reroll = (type: RerollType) => {
  axios
    .put<MessageResponse>(
      Config.url + "/user/" + type,
      {},
      {
        headers: { authorization: "Bearer " + localStorage.getItem("token") },
      },
    )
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
