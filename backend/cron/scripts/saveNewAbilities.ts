import "../../instrument";
import { runJob } from "./utils/runJob";
import { saveNewAbilities } from "./utils/abilities";

void runJob("saveNewAbilities", saveNewAbilities);
