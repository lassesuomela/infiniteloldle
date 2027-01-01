import "../../instrument";
import { runJob } from "./utils/runJob";
import { saveNewChampions } from "./utils/champions";

void runJob("saveNewChampions", saveNewChampions);
