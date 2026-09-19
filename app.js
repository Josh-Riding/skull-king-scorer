(() => {
  "use strict";

  const STORAGE_KEY = "skull-king-scorekeeper-v3";
  const ROUND_COUNT = 10;
  const BONUS_VALUES = { standard14: 10, black14: 20, mermaids: 20, pirates: 30, skull: 40 };
  const BONUS_LABELS = {
    standard14: "Colored 14s",
    black14: "Black 14s",
    mermaids: "Mermaids captured",
    pirates: "Pirates captured",
    skull: "Skull King captured"
  };

  const app = document.querySelector("#app");
  const blankBonus = () => ({ standard14: 0, black14: 0, mermaids: 0, pirates: 0, skull: 0 });
  const blankEntry = () => ({ bid: 0, tricks: 0, bonus: blankBonus(), bonusOpen: false });
  const freshState = () => ({
    screen: "setup",
    players: [{ name: "" }, { name: "" }],
    round: 1,
    totals: [],
    entries: [],
    kraken: false,
    history: []
  });

  let state = loadState();

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.players) && saved.players.length >= 2) return saved;
    } catch (_) {}
    return freshState();
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function escapeHtml(value) {
    const node = document.createElement("span");
    node.textContent = value;
    return node.innerHTML;
  }

  function playerName(index) {
    return state.players[index].name.trim() || `Player ${index + 1}`;
  }

  function scoreRound(entry, round = state.round) {
    const madeBid = entry.bid === entry.tricks;
    const base = entry.bid === 0
      ? (madeBid ? round * 10 : round * -10)
      : (madeBid ? entry.bid * 20 : Math.abs(entry.tricks - entry.bid) * -10);
    const bonus = madeBid
      ? Object.entries(entry.bonus).reduce((total, [type, count]) => total + BONUS_VALUES[type] * count, 0)
      : 0;
    return { madeBid, base, bonus, total: base + bonus };
  }

  function signed(number) {
    return `${number > 0 ? "+" : ""}${number}`;
  }

  function render() {
    if (state.screen === "setup") renderSetup();
    else if (state.screen === "game") renderGame();
    else renderResults();
    saveState();
  }

  function renderSetup() {
    app.innerHTML = `
      <section class="shell setup-screen">
        <header class="brand-lockup">
          <div class="skull-mark" aria-hidden="true">☠</div>
          <div><p class="kicker">THE SCOREKEEPER</p><h1>Skull King</h1></div>
        </header>
        <div class="hero-copy">
          <p class="chapter">Ready the crew</p>
          <h2>Who’s sailing?</h2>
          <p>Add every pirate at the table. Scores stay saved on this device.</p>
        </div>
        <form id="setup-form">
          <div class="section-label"><span>Players</span><b>${state.players.length} / 8</b></div>
          <div class="player-inputs">
            ${state.players.map((player, index) => `
              <label class="player-input">
                <span>${index + 1}</span>
                <input data-name="${index}" value="${escapeHtml(player.name)}" maxlength="20" placeholder="Pirate name" autocomplete="off" aria-label="Player ${index + 1} name">
                ${state.players.length > 2 ? `<button type="button" data-remove="${index}" aria-label="Remove player">×</button>` : ""}
              </label>`).join("")}
          </div>
          ${state.players.length < 8 ? `<button class="add-player" id="add-player" type="button"><span>+</span> Add another pirate</button>` : ""}
          <p class="form-error" id="form-error" role="alert"></p>
          <button class="cta" type="submit"><span>Begin voyage</span><b>→</b></button>
        </form>
        <details class="rules-card">
          <summary>Scoring aboard this ship <span>+</span></summary>
          <p>Make a bid above zero for 20 points per trick. Miss it and lose 10 per trick off. A zero bid earns or loses 10 points per card dealt. Capture bonuses only count when the bid is made.</p>
        </details>
      </section>`;

    document.querySelectorAll("[data-name]").forEach((input) => {
      input.addEventListener("input", (event) => {
        state.players[Number(event.target.dataset.name)].name = event.target.value;
        saveState();
      });
    });
    document.querySelectorAll("[data-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        state.players.splice(Number(button.dataset.remove), 1);
        render();
      });
    });
    document.querySelector("#add-player")?.addEventListener("click", () => {
      state.players.push({ name: "" });
      render();
    });
    document.querySelector("#setup-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (state.players.some((player) => !player.name.trim())) {
        document.querySelector("#form-error").textContent = "Every pirate needs a name.";
        return;
      }
      state.screen = "game";
      state.round = 1;
      state.totals = state.players.map(() => 0);
      state.entries = state.players.map(blankEntry);
      state.kraken = false;
      state.history = [];
      render();
    });
  }

  function stepper(label, value, playerIndex, type, bonusType = "") {
    return `
      <div class="stepper-row">
        <span>${label}</span>
        <div class="stepper">
          <button type="button" data-change="${type}" data-player="${playerIndex}" data-bonus="${bonusType}" data-delta="-1" aria-label="Decrease ${label}" ${value === 0 ? "disabled" : ""}>−</button>
          <output>${value}</output>
          <button type="button" data-change="${type}" data-player="${playerIndex}" data-bonus="${bonusType}" data-delta="1" aria-label="Increase ${label}" ${value === state.round ? "disabled" : ""}>+</button>
        </div>
      </div>`;
  }

  function renderGame() {
    const wonTricks = state.entries.reduce((total, entry) => total + entry.tricks, 0);
    const roundReady = wonTricks === state.round || wonTricks === state.round - 1;

    app.innerHTML = `
      <header class="game-nav shell">
        <button class="nav-action" id="end-game">End</button>
        <div><p class="kicker">ROUND ${state.round} OF ${ROUND_COUNT}</p><h1>${state.round} ${state.round === 1 ? "card" : "cards"} dealt</h1></div>
        <button class="nav-action" id="undo-round" ${state.history.length ? "" : "disabled"}>Undo</button>
      </header>
      <div class="round-progress"><span style="width:${state.round * 10}%"></span></div>
      <section class="shell game-screen">
        <p class="game-hint">Set each bid, then record the tricks won.</p>
        <div class="score-cards">
          ${state.players.map((player, index) => {
            const entry = state.entries[index];
            const preview = scoreRound(entry);
            const hasBonus = Object.values(entry.bonus).some(Boolean);
            return `
              <article class="score-card">
                <div class="player-heading">
                  <div><p>Player ${index + 1}</p><h2>${escapeHtml(playerName(index))}</h2></div>
                  <div class="total-score"><span>Total</span><strong>${state.totals[index]}</strong></div>
                </div>
                <div class="main-steppers">
                  ${stepper("Bid", entry.bid, index, "bid")}
                  ${stepper("Tricks", entry.tricks, index, "tricks")}
                </div>
                <button class="bonus-toggle" type="button" data-toggle-bonus="${index}" aria-expanded="${entry.bonusOpen}">
                  <span>Capture bonuses${hasBonus ? " •" : ""}</span><b>${entry.bonusOpen ? "−" : "+"}</b>
                </button>
                ${entry.bonusOpen ? `
                  <div class="bonus-panel">
                    ${Object.keys(BONUS_VALUES).map((type) => stepper(`${BONUS_LABELS[type]} <em>+${BONUS_VALUES[type]}</em>`, entry.bonus[type], index, "bonus", type)).join("")}
                    ${!preview.madeBid && hasBonus ? `<p class="bonus-warning">These bonuses won’t count unless the bid is made.</p>` : ""}
                  </div>` : ""}
                <div class="score-preview"><span>Round preview</span><strong class="${preview.total < 0 ? "loss" : "gain"}">${signed(preview.total)}</strong></div>
              </article>`;
          }).join("")}
        </div>
        <footer class="round-actions">
          <p class="assignment ${roundReady ? "ready" : ""}">${wonTricks} winning tricks assigned ${roundReady ? "✓" : `— needs ${state.round} or ${state.round - 1}`}</p>
          <button class="cta" id="score-round" ${roundReady ? "" : "disabled"}><span>${state.round === ROUND_COUNT ? "Finish voyage" : "Score round"}</span><b>→</b></button>
        </footer>
      </section>
      <dialog class="modal" id="kraken-dialog">
        <div class="modal-icon">◉</div>
        <p class="kicker">ONE TRICK UNCLAIMED</p>
        <h2>Did the Kraken strike?</h2>
        <p>Only ${state.round - 1} of ${state.round} tricks has a winner. Confirm that the Kraken cancelled the missing trick.</p>
        <div class="modal-actions">
          <button class="cta" id="confirm-kraken"><span>Yes, Kraken struck</span><b>→</b></button>
          <button class="secondary" id="cancel-kraken">Go back</button>
        </div>
      </dialog>
      <dialog class="modal" id="end-dialog">
        <div class="modal-icon">⚑</div>
        <p class="kicker">END VOYAGE</p>
        <h2>What should happen?</h2>
        <p>Final scores use completed rounds only. Restarting clears the scores and begins round one with this same crew.</p>
        <div class="modal-actions">
          <button class="cta" id="show-scores"><span>End & show scores</span><b>→</b></button>
          <button class="danger-button" id="restart-game">Restart game</button>
          <button class="secondary" id="cancel-end">Keep playing</button>
        </div>
      </dialog>`;

    document.querySelectorAll("[data-change]").forEach((button) => button.addEventListener("click", () => changeValue(button)));
    document.querySelectorAll("[data-toggle-bonus]").forEach((button) => button.addEventListener("click", () => {
      state.entries[Number(button.dataset.toggleBonus)].bonusOpen = !state.entries[Number(button.dataset.toggleBonus)].bonusOpen;
      render();
    }));
    document.querySelector("#score-round").addEventListener("click", () => {
      if (wonTricks === state.round - 1) document.querySelector("#kraken-dialog").showModal();
      else finishRound(false);
    });
    document.querySelector("#confirm-kraken").addEventListener("click", () => finishRound(true));
    document.querySelector("#cancel-kraken").addEventListener("click", () => document.querySelector("#kraken-dialog").close());
    document.querySelector("#undo-round").addEventListener("click", undoRound);
    document.querySelector("#end-game").addEventListener("click", () => {
      document.querySelector("#end-dialog").showModal();
    });
    document.querySelector("#show-scores").addEventListener("click", () => {
      state.screen = "results";
      render();
    });
    document.querySelector("#restart-game").addEventListener("click", restartWithSameCrew);
    document.querySelector("#cancel-end").addEventListener("click", () => document.querySelector("#end-dialog").close());
    document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    }));
  }

  function changeValue(button) {
    const playerIndex = Number(button.dataset.player);
    const delta = Number(button.dataset.delta);
    const entry = state.entries[playerIndex];
    if (button.dataset.change === "bid") entry.bid = Math.max(0, Math.min(state.round, entry.bid + delta));
    if (button.dataset.change === "tricks") {
      const otherTricks = state.entries.reduce((total, item, index) => total + (index === playerIndex ? 0 : item.tricks), 0);
      entry.tricks = Math.max(0, Math.min(state.round - otherTricks, entry.tricks + delta));
    }
    if (button.dataset.change === "bonus") {
      const type = button.dataset.bonus;
      entry.bonus[type] = Math.max(0, Math.min(state.round, entry.bonus[type] + delta));
    }
    render();
  }

  function finishRound(krakenStruck) {
    const required = state.round - (krakenStruck ? 1 : 0);
    const assigned = state.entries.reduce((total, entry) => total + entry.tricks, 0);
    if (assigned !== required) return;
    state.history.push({
      round: state.round,
      totals: [...state.totals],
      entries: structuredClone(state.entries),
      kraken: krakenStruck
    });
    state.totals = state.totals.map((total, index) => total + scoreRound(state.entries[index]).total);
    if (state.round === ROUND_COUNT) state.screen = "results";
    else {
      state.round += 1;
      state.entries = state.players.map(blankEntry);
      state.kraken = false;
    }
    render();
  }

  function restartWithSameCrew() {
    state.screen = "game";
    state.round = 1;
    state.totals = state.players.map(() => 0);
    state.entries = state.players.map(blankEntry);
    state.kraken = false;
    state.history = [];
    render();
  }

  function undoRound() {
    const previous = state.history.pop();
    if (!previous) return;
    state.round = previous.round;
    state.totals = previous.totals;
    state.entries = previous.entries;
    state.kraken = previous.kraken;
    render();
  }

  function renderResults() {
    const standings = state.players
      .map((player, index) => ({ name: playerName(index), score: state.totals[index] }))
      .sort((a, b) => b.score - a.score);
    const winningScore = standings[0].score;
    const winners = standings.filter((player) => player.score === winningScore);
    app.innerHTML = `
      <section class="shell results-screen">
        <header class="brand-lockup"><div class="skull-mark">♛</div><div><p class="kicker">VOYAGE COMPLETE</p><h1>Final standings</h1></div></header>
        <div class="winner-card">
          <p>${winners.length > 1 ? "CAPTAINS OF THE SEVEN SEAS" : "CAPTAIN OF THE SEVEN SEAS"}</p>
          <h2>${winners.map((winner) => escapeHtml(winner.name)).join(" & ")}</h2>
          <strong>${winningScore}</strong>
        </div>
        <ol class="standings">
          ${standings.map((player, index) => `<li class="${player.score === winningScore ? "leader" : ""}"><span>${index + 1}</span><b>${escapeHtml(player.name)}</b><strong>${player.score}</strong></li>`).join("")}
        </ol>
        <button class="cta" id="new-game"><span>New voyage</span><b>→</b></button>
      </section>`;
    document.querySelector("#new-game").addEventListener("click", () => {
      const previousPlayers = state.players.map((player) => ({ name: player.name }));
      state = freshState();
      state.players = previousPlayers;
      render();
    });
  }

  render();
})();
