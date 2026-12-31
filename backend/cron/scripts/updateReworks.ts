import "dotenv/config";
import { parseArgs } from "node:util";
import { updateReworks } from "./utils/reworks";
import { runJob } from "./utils/runJob";

void runJob("updateReworks", async () => {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });
  return updateReworks(values);
});
