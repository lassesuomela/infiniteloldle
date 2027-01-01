import { useEffect, useRef, useState } from "react";
import type { CheckUserResponse, NewPlayerHelp } from "../../../../types/api";
import api from "../../../../utils/api";

// The extra help half of the new players get until their first solve, or null.
export function useNewPlayerHelp(round: number): NewPlayerHelp | null {
  const [loaded, setLoaded] = useState<{
    round: number;
    help: NewPlayerHelp | null;
  } | null>(null);
  // Help never comes back, so everyone else is asked about only once.
  const isOver = useRef(false);

  useEffect(() => {
    if (isOver.current || !localStorage.getItem("token")) return;
    let isStale = false;
    api
      .get<CheckUserResponse>("/user")
      .then(({ data }) => {
        if (isStale || data.status !== "success") return;
        const help = data.player.newPlayerHelp ?? null;
        isOver.current = help === null;
        setLoaded({ round, help });
      })
      .catch((error: unknown) => {
        console.log(error);
      });
    return () => {
      isStale = true;
    };
  }, [round]);

  return loaded?.round === round ? loaded.help : null;
}
