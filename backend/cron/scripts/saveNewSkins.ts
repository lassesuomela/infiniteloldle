import "../../instrument";
import { runJob } from "./utils/runJob";
import { saveNewSkins } from "./utils/skins";

void runJob("saveNewSkins", saveNewSkins);
