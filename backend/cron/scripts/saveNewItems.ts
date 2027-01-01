import "../../instrument";
import { saveNewItems } from "./utils/items";
import { runJob } from "./utils/runJob";

void runJob("saveNewItems", saveNewItems);
