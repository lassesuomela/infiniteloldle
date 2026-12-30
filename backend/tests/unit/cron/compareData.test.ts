import { compareData } from "../../../cron/scripts/utils/compareData";
import { championFixture } from "../../helpers/fixtures";
import { championData } from "./fixtures";

const saved = () => {
  const upstream = championData();
  return {
    ...championFixture({
      id: 7,
      championKey: upstream.id,
      name: upstream.name,
      title: upstream.title,
      skinCount: 2,
    }),
    skins: upstream.skins.map(({ num, name }) => ({ key: String(num), name })),
    abilities: upstream.abilities.map(({ key, name }) => ({ key, name })),
  };
};

describe("compareData", () => {
  it("finds nothing in complete data", () => {
    expect(compareData([championData()], [saved()])).toEqual({
      missing: [],
      outdated: [],
    });
  });

  it("reports a missing champion", () => {
    expect(compareData([championData()], []).missing).toEqual([
      "champion Locke",
    ]);
  });

  it("reports missing skins, abilities, empty fields and a wrong skinCount", () => {
    const champion = saved();
    champion.skins.pop();
    champion.abilities.pop();
    champion.region = "";
    champion.gender = null;

    expect(compareData([championData()], [champion]).missing).toEqual([
      "Locke skin 1 (High Noon Locke)",
      "Locke ability R (Ability R)",
      "Locke gender is empty",
      "Locke region is empty",
      "Locke skinCount is 2, has 1",
    ]);
  });

  it("reports changed titles and names as outdated, not missing", () => {
    const champion = saved();
    champion.title = "the Old One";
    champion.abilities[1] = { key: "Q", name: "Old Q" };

    expect(compareData([championData()], [champion])).toEqual({
      missing: [],
      outdated: [
        'Locke title "the Old One" is now "the Ashen Exorcist"',
        'Locke ability Q "Old Q" is now "Ability Q"',
      ],
    });
  });

  it("accepts one half of a two-part ability name and other spelling", () => {
    const upstream = championData();
    upstream.abilities[1] = {
      key: "Q",
      name: "Javelin Toss / Takedown",
      iconUrl: "",
    };
    const champion = saved();
    champion.abilities[1] = { key: "Q", name: "Javelin  toss" };

    expect(compareData([upstream], [champion]).outdated).toEqual([]);
  });
});
