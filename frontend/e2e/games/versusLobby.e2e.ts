import {
  answerOf,
  createLobby,
  expect,
  joinByLink,
  leaveGame,
  leaveRoom,
  lowerSetting,
  nickname,
  setOnlyMode,
  startGame,
  test,
} from "../support/versusRoom";

test("a kicked guest rejoins by code and the host starts anyway", async ({
  player,
  newGuest,
}) => {
  test.slow();
  const host = player.page;
  const { code } = await createLobby(host);

  const guest = await newGuest();
  await guest.goto("/game/versus", { waitUntil: "commit" });
  // Only once the profile exists and the page has reloaded.
  await expect(guest.getByRole("button", { name: "Create lobby" })).toBeEnabled(
    { timeout: 30_000 },
  );
  const joinWith = async (typed: string) => {
    await guest.getByLabel("Room code or invite link").fill(typed);
    await guest.getByRole("button", { name: "Join", exact: true }).click();
  };

  await joinWith("ZZZZ ZZZZ");
  await expect(guest.getByRole("alert")).toHaveText(
    "Room not found. Check the code, or ask the host for a new link.",
  );
  await joinWith(code);
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible();

  await host
    .getByRole("button", { name: `Kick ${await nickname(guest)}` })
    .click();
  await host
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(guest.getByText("You were removed from the room")).toBeVisible();
  await expect(host.getByText("Invite players to start")).toBeVisible();

  await guest.getByRole("button", { name: "Back to versus" }).click();
  await joinWith(`${code.slice(0, 4)} ${code.slice(4)}`.toLowerCase());
  await expect(guest.getByRole("button", { name: "Ready up" })).toBeVisible();

  // Shows once the host sees the guest, and "Start game" is disabled without one too.
  const startAnyway = host.getByRole("button", { name: "Start anyway" });
  await expect(startAnyway).toBeVisible();
  await expect(host.getByRole("button", { name: "Start game" })).toBeDisabled();
  await startAnyway.click();
  await expect(guest.getByRole("list", { name: "Scoreboard" })).toBeVisible();

  await leaveGame(guest);
  await expect(host.getByText(/^Game over/).first()).toBeVisible();
  await leaveRoom(host);
});

test("a running game refuses newcomers, and leaving it asks first", async ({
  player,
  newGuest,
}) => {
  test.slow();
  const host = player.page;
  const { code, link } = await createLobby(host);
  await setOnlyMode(host, "Champion");
  const guest = await newGuest();
  await joinByLink(guest, link);
  await startGame(host, [guest]);
  await answerOf(code, 1);

  const late = await newGuest();
  await late.goto(link, { waitUntil: "commit" });
  await expect(late.getByRole("alert")).toHaveText(
    "That game has already started. Wait for it to end, or ask the host for a new room.",
    { timeout: 30_000 },
  );

  // Not goBack(): the page cancels the navigation.
  await guest.evaluate(() => history.back());
  const dialog = guest.getByRole("alertdialog");
  await expect(dialog.getByText("Leave the game?")).toBeVisible();
  await dialog.getByRole("button", { name: "Stay" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(guest.getByRole("list", { name: "Scoreboard" })).toBeVisible();

  await leaveGame(guest);
  await expect(
    host.getByText("The game ended early: not enough players were left."),
  ).toBeVisible();

  await leaveRoom(host);
});

test("a full room turns players away until someone leaves", async ({
  player,
  newGuest,
}) => {
  test.slow();
  const host = player.page;
  const { link } = await createLobby(host);
  await lowerSetting(host, "max players", 2);
  const guest = await newGuest();
  await joinByLink(guest, link);

  const late = await newGuest();
  await late.goto(link, { waitUntil: "commit" });
  await expect(late.getByRole("alert")).toHaveText(
    "This room is full (2/2). Ask the host to raise the player limit, or wait for a spot.",
    { timeout: 30_000 },
  );

  await leaveRoom(guest);
  await joinByLink(late, link);
  await leaveRoom(late);
  await leaveRoom(host);
});

test("a second tab takes over, and the first can take it back", async ({
  player,
}) => {
  const first = player.page;
  const { link } = await createLobby(first);
  const inLobby = "Invite players to start";
  const replaced = "Versus is open in another tab";

  const second = await first.context().newPage();
  await second.goto(link);
  await expect(second.getByText(inLobby)).toBeVisible();
  await expect(first.getByText(replaced)).toBeVisible();

  await first.getByRole("button", { name: "Use this tab" }).click();
  await expect(first.getByText(inLobby)).toBeVisible();
  await expect(second.getByText(replaced)).toBeVisible();
  await leaveRoom(first);
});
