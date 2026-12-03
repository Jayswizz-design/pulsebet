import "dotenv/config";
import cors from "cors";
import express from "express";
import { randomInt, randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  featuredBets,
  sportsSelections,
  stats,
  virtualGames
} from "./data.js";
import { requireAuth, verifyAuthToken } from "./auth.js";
import { connectToDatabase } from "./db.js";
import { getFeaturedFixtureDetails, getLiveFixtures, getVerifiedLiveGames } from "./live-service.js";
import { Bet } from "./models/Bet.js";
import { createPasswordReset, deactivateUser, getUserById, loginUser, reactivateUser, registerUser, resetPassword } from "./user-store.js";

const app = express();
const port = process.env.PORT || 4000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, "../../client/dist");
let databaseReady = false;
let cachedLiveGames = { fixtures: [], source: "Waiting for live feed", live: false, lastUpdated: null };
let isRefreshingLiveGames = false;

app.use(cors());
app.use(express.json());

function ensureDatabase(res) {
  if (databaseReady) {
    return true;
  }

  res.status(503).json({
    message: "Database is not available yet. Public sportsbook feeds still work."
  });
  return false;
}
function getBetBonusRate(betType, picksCount) {
  if (betType !== "multiple") {
    return 0;
  }

  if (picksCount >= 10) {
    return 15;
  }

  if (picksCount >= 7) {
    return 10;
  }

  if (picksCount >= 5) {
    return 5;
  }

  if (picksCount >= 3) {
    return 2;
  }

  return 0;
}

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", databaseReady });
});

app.get("/api/ready", (_req, res) => {
  res.status(databaseReady ? 200 : 503).json({ status: databaseReady ? "ready" : "starting", databaseReady });
});

app.get("/api/live-center", async (_req, res) => {
  const liveData = await getLiveFixtures();
  res.json({
    fixtures: liveData.fixtures,
    source: liveData.source,
    live: liveData.live,
    lastUpdated: new Date().toISOString()
  });
});

app.get("/api/live-games", (_req, res) => {
  res.json(cachedLiveGames);
});

async function refreshLiveGames() {
  if (isRefreshingLiveGames) return;
  isRefreshingLiveGames = true;
  try {
    const payload = await getVerifiedLiveGames();
    cachedLiveGames = { ...payload, lastUpdated: new Date().toISOString() };
  } catch (error) {
    console.error("Live games refresh failed", error?.message || error);
    cachedLiveGames = { fixtures: [], source: "Live providers unavailable", live: false, lastUpdated: new Date().toISOString() };
  } finally {
    isRefreshingLiveGames = false;
  }
}

const liveGamesRefreshInterval = setInterval(refreshLiveGames, 60_000);
liveGamesRefreshInterval.unref();
refreshLiveGames();

function isLiveFixture(fixture) {
  if (fixture?.isLive === true) {
    return true;
  }

  const status = String(fixture?.status || "");
  return /live|in[- ]play|1st|2nd|3rd|4th|ht|half|q[1-4]|minute/i.test(status);
}

function isFinishedFixture(fixture) {
  const status = String(fixture?.status || "");
  return /finished|full[ -]?time|ended|after extra time|penalties|cancelled|abandoned|postponed/i.test(status);
}

function hasStartedByApiTime(fixture, nowMs = Date.now()) {
  if (!fixture?.startsAt) {
    return false;
  }
  const startsAtMs = Date.parse(fixture.startsAt);
  if (Number.isNaN(startsAtMs)) {
    return false;
  }
  return startsAtMs <= nowMs;
}

app.get("/api/live-window", async (req, res) => {
  const minutes = Math.min(180, Math.max(15, Number(req.query.minutes) || 60));
  const liveData = await getLiveFixtures();
  const now = Date.now();
  const maxTime = now + minutes * 60 * 1000;

  const fixtures = (Array.isArray(liveData.fixtures) ? liveData.fixtures : []).filter((fixture) => {
    if (isLiveFixture(fixture)) {
      return true;
    }

    if (!fixture?.startsAt) {
      return false;
    }

    const startsAtMs = Date.parse(fixture.startsAt);
    if (Number.isNaN(startsAtMs)) {
      return false;
    }

    return startsAtMs >= now && startsAtMs <= maxTime;
  });

  res.json({
    source: liveData.source,
    minutes,
    fixtures,
    live: liveData.live,
    lastUpdated: new Date().toISOString()
  });
});

app.get("/api/live-now", async (_req, res) => {
  const liveData = await getLiveFixtures();
  const now = Date.now();
  const maxAgeMs = 4 * 60 * 60 * 1000;
  const fixtures = (Array.isArray(liveData.fixtures) ? liveData.fixtures : []).filter((fixture) => {
    if (isFinishedFixture(fixture)) {
      return false;
    }

    if (isLiveFixture(fixture)) {
      return true;
    }

    if (!hasStartedByApiTime(fixture, now)) {
      return false;
    }

    const startsAtMs = Date.parse(fixture.startsAt);
    return Number.isFinite(startsAtMs) ? now - startsAtMs <= maxAgeMs : false;
  });

  res.json({
    source: liveData.source,
    fixtures,
    live: liveData.live,
    lastUpdated: new Date().toISOString()
  });
});

app.get("/api/match-center", async (_req, res) => {
  const details = await getFeaturedFixtureDetails();
  res.json({
    ...details,
    lastUpdated: new Date().toISOString()
  });
});

app.get("/api/featured-bets", (_req, res) => {
  res.json(featuredBets);
});

app.get("/api/stats", (_req, res) => {
  res.json(stats);
});

app.get("/api/sports", (_req, res) => {
  res.json(sportsSelections);
});

function buildVirtualGameLivePayload(game, index = 0) {
  const cadenceMinutesMatch = String(game?.cadence || "").match(/(\d+)/);
  const cadenceMinutes = cadenceMinutesMatch ? Number(cadenceMinutesMatch[1]) : 5;
  const now = Date.now();
  const windowMs = cadenceMinutes * 60 * 1000;
  const elapsedInWindow = now % windowMs;
  const nextStartMs = now - elapsedInWindow + windowMs;
  const isLive = elapsedInWindow <= Math.min(45 * 1000, windowMs / 4);

  return {
    ...game,
    isLive,
    startsAt: new Date(nextStartMs + index * 15000).toISOString(),
    status: isLive ? "Live" : "Upcoming"
  };
}

function buildVirtualPlaySession(game) {
  const category = String(game.category || "").toLowerCase();
  const sessionId = randomUUID();

  if (category === "football") {
    const homeTeam = game.homeTeam || "Pulse FC";
    const awayTeam = game.awayTeam || "Metro United";
    const score = { home: 0, away: 0 };
    const updates = Array.from({ length: 18 }, (_, index) => {
      const minute = (index + 1) * 5;
      let event = minute + "′ — The teams battle for control.";
      if (randomInt(0, 100) < 12) {
        const side = randomInt(0, 2) === 0 ? "home" : "away";
        score[side] += 1;
        event = minute + "′ — GOAL! " + (side === "home" ? homeTeam : awayTeam) + " find the net.";
      }
      return { label: minute + "′", minute, homeScore: score.home, awayScore: score.away, event };
    });
    const winnerId = score.home === score.away ? "draw" : score.home > score.away ? "home" : "away";
    return {
      sessionId,
      category: "Football",
      homeTeam,
      awayTeam,
      tickMs: 800,
      updates,
      winnerId,
      resultLabel: homeTeam + " " + score.home + "–" + score.away + " " + awayTeam
    };
  }

  if (category === "basketball") {
    const homeTeam = game.homeTeam || "Metro Hoops";
    const awayTeam = game.awayTeam || "City Five";
    const score = { home: 0, away: 0 };
    const isStreetball = game.id === "virtual-basketball-street";
    const updates = isStreetball ? [] : Array.from({ length: 16 }, (_, index) => {
      const quarter = Math.floor(index / 4) + 1;
      for (let play = 0; play < 4; play += 1) {
        const side = randomInt(0, 2) === 0 ? "home" : "away";
        score[side] += randomInt(0, 100) < 38 ? 3 : 2;
      }
      return {
        label: "Q" + quarter + " · " + (((index % 4) + 1) * 3) + ":00",
        quarter,
        homeScore: score.home,
        awayScore: score.away,
        event: "Quarter " + quarter + " action — both teams trade baskets."
      };
    });
    if (isStreetball) {
      for (let point = 1; point <= 12 && score.home < 21 && score.away < 21; point += 1) {
        const side = randomInt(0, 2) === 0 ? "home" : "away";
        const points = randomInt(0, 100) < 30 ? 3 : 2;
        score[side] += points;
        updates.push({
          label: "Run " + point,
          homeScore: score.home,
          awayScore: score.away,
          event: (side === "home" ? homeTeam : awayTeam) + " score " + points + " in the 3×3 run."
        });
      }
      if (score.home === score.away || (score.home < 21 && score.away < 21)) {
        const side = score.home <= score.away ? "home" : "away";
        score[side] = 21;
        updates.push({
          label: "Game point",
          homeScore: score.home,
          awayScore: score.away,
          event: (side === "home" ? homeTeam : awayTeam) + " close it out at game point."
        });
      }
    }
    if (score.home === score.away) {
      const side = randomInt(0, 2) === 0 ? "home" : "away";
      score[side] += 2;
      updates[updates.length - 1] = {
        ...updates[updates.length - 1],
        label: "OT · Final",
        homeScore: score.home,
        awayScore: score.away,
        event: "Overtime winner! A decisive basket settles it."
      };
    }
    const winnerId = score.home > score.away ? "home" : "away";
    return {
      sessionId,
      category: "Basketball",
      homeTeam,
      awayTeam,
      tickMs: isStreetball ? 800 : 850,
      updates,
      winnerId,
      resultLabel: homeTeam + " " + score.home + "–" + score.away + " " + awayTeam
    };
  }

  if (category === "tennis") {
    const homeTeam = game.homeTeam || "Jade Court";
    const awayTeam = game.awayTeam || "Ace Point";
    const sets = { home: 0, away: 0 };
    const games = { home: 0, away: 0 };
    const updates = [];
    let setNumber = 1;
    while (sets.home < 2 && sets.away < 2 && updates.length < 30) {
      const side = randomInt(0, 2) === 0 ? "home" : "away";
      games[side] += 1;
      const setWon = (games[side] >= 6 && games[side] - games[side === "home" ? "away" : "home"] >= 2)
        || games[side] === 7;
      const event = (side === "home" ? homeTeam : awayTeam) + (setWon ? " take the set." : " win the game.");
      if (setWon) {
        sets[side] += 1;
        games.home = 0;
        games.away = 0;
      }
      updates.push({
        label: "Set " + setNumber + " · Games " + games.home + "–" + games.away,
        homeScore: sets.home,
        awayScore: sets.away,
        event
      });
      if (setWon) setNumber += 1;
    }
    if (sets.home === sets.away) {
      sets.home += 1;
      updates.push({ label: "Final set", homeScore: sets.home, awayScore: sets.away, event: homeTeam + " take the deciding set." });
    }
    const winnerId = sets.home > sets.away ? "home" : "away";
    return {
      sessionId, category: "Tennis", homeTeam, awayTeam, tickMs: 500, updates, winnerId,
      resultLabel: homeTeam + " " + sets.home + "–" + sets.away + " " + awayTeam
    };
  }

  if (category === "cricket") {
    const homeTeam = game.homeTeam || "Coastal Strikers";
    const awayTeam = game.awayTeam || "Metro Blazers";
    const score = { home: 0, away: 0 };
    const wickets = { home: 0, away: 0 };
    const updates = [];
    for (const side of ["home", "away"]) {
      for (let over = 1; over <= 5; over += 1) {
        const runs = randomInt(2, 13);
        const lostWickets = randomInt(0, 3) === 0 ? 1 : 0;
        score[side] += runs;
        wickets[side] = Math.min(10, wickets[side] + lostWickets);
        updates.push({
          label: (side === "home" ? "1st innings" : "2nd innings") + " · Over " + over,
          homeScore: score.home,
          awayScore: score.away,
          event: (side === "home" ? homeTeam : awayTeam) + " score " + runs + " runs" + (lostWickets ? " and lose a wicket." : ".")
        });
      }
    }
    if (score.home === score.away) {
      const side = randomInt(0, 2) === 0 ? "home" : "away";
      score[side] += randomInt(1, 7);
      updates.push({ label: "Super over", homeScore: score.home, awayScore: score.away, event: "A super over breaks the tie." });
    }
    const winnerId = score.home > score.away ? "home" : "away";
    return {
      sessionId, category: "Cricket", homeTeam, awayTeam, tickMs: 650, updates, winnerId,
      resultLabel: homeTeam + " " + score.home + "–" + score.away + " " + awayTeam
    };
  }

  if (category === "ice hockey") {
    const homeTeam = game.homeTeam || "Northern Lights";
    const awayTeam = game.awayTeam || "Harbor Wolves";
    const score = { home: 0, away: 0 };
    const updates = Array.from({ length: 18 }, (_, index) => {
      let event = "Both sides defend through the period.";
      if (randomInt(0, 100) < 24) {
        const side = randomInt(0, 2) === 0 ? "home" : "away";
        score[side] += 1;
        event = "GOAL! " + (side === "home" ? homeTeam : awayTeam) + " score on the rush.";
      }
      return {
        label: "P" + (Math.floor(index / 6) + 1) + " · " + String((index % 6) * 3).padStart(2, "0") + ":00",
        homeScore: score.home,
        awayScore: score.away,
        event
      };
    });
    if (score.home === score.away) {
      const side = randomInt(0, 2) === 0 ? "home" : "away";
      score[side] += 1;
      updates.push({ label: "OT · Final", homeScore: score.home, awayScore: score.away, event: "Sudden death! The overtime goal decides it." });
    }
    const winnerId = score.home > score.away ? "home" : "away";
    return {
      sessionId, category: "Ice Hockey", homeTeam, awayTeam, tickMs: 750, updates, winnerId,
      resultLabel: homeTeam + " " + score.home + "–" + score.away + " " + awayTeam
    };
  }

  if (category === "volleyball") {
    const homeTeam = game.homeTeam || "Coast Spikers";
    const awayTeam = game.awayTeam || "Metro Aces";
    const sets = { home: 0, away: 0 };
    const updates = [];
    let setNumber = 1;
    while (sets.home < 2 && sets.away < 2 && updates.length < 40) {
      const points = { home: 0, away: 0 };
      while (Math.max(points.home, points.away) < 7 || Math.abs(points.home - points.away) < 2) {
        const side = randomInt(0, 2) === 0 ? "home" : "away";
        points[side] += 1;
        const setWon = points[side] >= 7 && points[side] - points[side === "home" ? "away" : "home"] >= 2;
        if (setWon) sets[side] += 1;
        updates.push({
          label: "Set " + setNumber + " · Points " + points.home + "–" + points.away,
          homeScore: sets.home,
          awayScore: sets.away,
          event: (side === "home" ? homeTeam : awayTeam) + (setWon ? " win the set." : " win the rally.")
        });
        if (setWon || updates.length >= 40) break;
      }
      setNumber += 1;
    }
    if (sets.home === sets.away) {
      sets.home += 1;
      updates.push({ label: "Final set", homeScore: sets.home, awayScore: sets.away, event: homeTeam + " take the deciding set." });
    }
    const winnerId = sets.home > sets.away ? "home" : "away";
    return {
      sessionId, category: "Volleyball", homeTeam, awayTeam, tickMs: 400, updates, winnerId,
      resultLabel: homeTeam + " " + sets.home + "–" + sets.away + " " + awayTeam
    };
  }

  if (category === "racing") {
    const raceNames = Array.isArray(game.runners) && game.runners.length
      ? game.runners
      : ["Rapid Comet", "Gold Flash", "Storm Chaser", "Blue Ember", "Lucky Strike"];
    const runners = raceNames
      .map((name, index) => ({ id: "runner-" + (index + 1), name }));
    const progressById = Object.fromEntries(runners.map((runner) => [runner.id, 0]));
    const finisherOrder = [];
    const updates = Array.from({ length: 18 }, (_, index) => {
      const elapsedMs = (index + 1) * 1000;
      const crossedThisStep = [];
      runners.forEach((runner) => {
        if (progressById[runner.id] >= 100) {
          return;
        }
        progressById[runner.id] = Math.min(100, progressById[runner.id] + randomInt(5, 11));
        if (progressById[runner.id] >= 100) {
          crossedThisStep.push(runner);
        }
      });
      crossedThisStep
        .sort((left, right) => progressById[right.id] - progressById[left.id])
        .forEach((runner) => finisherOrder.push(runner.id));
      let eventFinishers = crossedThisStep;
      if (index === 17) {
        const remaining = runners
          .filter((runner) => !finisherOrder.includes(runner.id))
          .sort((left, right) => progressById[right.id] - progressById[left.id]);
        remaining.forEach((runner) => {
          progressById[runner.id] = 100;
          finisherOrder.push(runner.id);
        });
        eventFinishers = crossedThisStep.concat(remaining);
      }
      return {
        label: "00:" + String(index + 1).padStart(2, "0"),
        elapsedMs,
        event: eventFinishers.length
          ? eventFinishers.map((runner) => runner.name).join(" and ") + (eventFinishers.length === 1 ? " crosses" : " cross") + " the line!"
          : "The field charges toward the finish.",
        runners: runners.map(({ id, name }) => ({
          id,
          name,
          progress: progressById[id]
        }))
      };
    });
    const finalOrder = finisherOrder.map((id) => runners.find((runner) => runner.id === id));
    return {
      sessionId,
      category: "Racing",
      tickMs: 800,
      updates,
      winnerId: finalOrder[0].id,
      winnerName: finalOrder[0].name,
      resultLabel: finalOrder[0].name + " takes the win.",
      finalOrder: finalOrder.map(({ id, name }, index) => ({ id, name, place: index + 1 }))
    };
  }

  return null;
}

app.get("/api/virtual-games", (req, res) => {
  const category = String(req.query.category || "").trim().toLowerCase();
  const filtered = category
    ? virtualGames.filter((game) => String(game.category || "").toLowerCase() === category)
    : virtualGames;

  res.json(filtered.map((game, index) => buildVirtualGameLivePayload(game, index)));
});

app.post("/api/virtual-games/:id/play", (req, res) => {
  const game = virtualGames.find((item) => item.id === req.params.id);
  if (!game) {
    res.status(404).json({ message: "Virtual game not found." });
    return;
  }

  const stake = Number(req.body?.stake);
  if (!Number.isSafeInteger(stake) || stake < 100 || stake > 1000000) {
    res.status(400).json({ message: "Practice stake must be between NGN 100 and NGN 1,000,000." });
    return;
  }

  const session = buildVirtualPlaySession(game);
  if (!session) {
    res.status(400).json({ message: "This virtual game is not playable yet." });
    return;
  }

  const pick = String(req.body?.pick || "");
  const validPicks = session.category === "Football"
    ? ["home", "draw", "away"]
    : session.category === "Racing"
      ? session.finalOrder.map((runner) => runner.id)
      : ["home", "away"];
  if (!validPicks.includes(pick)) {
    res.status(400).json({ message: "Choose a valid game prediction before playing." });
    return;
  }

  const practiceOdds = session.category === "Football"
    ? pick === "draw" ? 3.2 : pick === "home" ? 2.3 : 2.9
    : session.category === "Racing" ? 4.0 : 1.9;
  res.json({
    ...session,
    pick,
    practiceStake: stake,
    practiceOdds,
    potentialPracticeReturn: Number((stake * practiceOdds).toFixed(2))
  });
});

app.post("/api/auth/register", async (req, res) => {
  if (!ensureDatabase(res)) {
    return;
  }

  const { name, email, password } = req.body || {};

  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string" || !name.trim() || !email.trim() || !password) {
    res.status(400).json({ message: "Name, email, and password are required." });
    return;
  }

  if (name.trim().length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || password.length < 8 || password.length > 128) {
    res.status(400).json({ message: "Use a valid email, a name under 80 characters, and a password between 8 and 128 characters." });
    return;
  }

  try {
    const result = await registerUser({ name, email, password });

    if (result.error) {
      res.status(409).json({ message: result.error });
      return;
    }

    res.status(201).json({
      user: result.user,
      token: result.token,
      message: "Registration successful."
    });
  } catch (error) {
    if (error?.code === 11000) {
      res.status(409).json({ message: "An account with that email already exists." });
      return;
    }
    res.status(500).json({ message: "Unable to register right now." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  if (!ensureDatabase(res)) {
    return;
  }

  const { email, password } = req.body || {};

  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    res.status(400).json({ message: "Email and password are required." });
    return;
  }

  try {
    const result = await loginUser({ email, password });

    if (result.error) {
      res.status(result.code === "ACCOUNT_DEACTIVATED" ? 403 : 401).json({ message: result.error, code: result.code });
      return;
    }

    res.json({ user: result.user, token: result.token });
  } catch (_error) {
    res.status(500).json({ message: "Unable to log in right now." });
  }
});

app.post("/api/auth/reactivate", async (req, res) => {
  if (!ensureDatabase(res)) return;
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    res.status(400).json({ message: "Email and password are required." }); return;
  }
  try {
    const result = await reactivateUser({ email, password });
    if (result.error) { res.status(401).json({ message: result.error }); return; }
    res.json({ user: result.user, token: result.token, message: "Account reactivated." });
  } catch { res.status(500).json({ message: "Unable to reactivate this account right now." }); }
});

app.post("/api/auth/forgot-password", async (req, res) => {
  if (!ensureDatabase(res)) return;
  const { email } = req.body || {};
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ message: "Enter a valid email address." }); return;
  }
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, EMAIL_FROM, PUBLIC_APP_URL } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !EMAIL_FROM || !PUBLIC_APP_URL) {
    res.status(503).json({ message: "Password reset email is not configured yet. Please contact support." }); return;
  }
  try {
    const reset = await createPasswordReset(email);
    if (reset) {
      const transporter = nodemailer.createTransport({ host: SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === "true", auth: { user: SMTP_USER, pass: SMTP_PASS } });
      const resetUrl = new URL(`/reset-password?token=${encodeURIComponent(reset.token)}`, PUBLIC_APP_URL).toString();
      await transporter.sendMail({ from: EMAIL_FROM, to: reset.email, subject: "Reset your PulseBet password", text: `Hello ${reset.name},\n\nUse this link within 15 minutes to reset your password: ${resetUrl}\n\nIf you did not request this, ignore this message.` });
    }
    res.json({ message: "If an account exists for that email, a password reset link has been sent." });
  } catch { res.status(500).json({ message: "Unable to send a reset email right now. Please try again later." }); }
});

app.post("/api/auth/reset-password", async (req, res) => {
  if (!ensureDatabase(res)) return;
  const { token, password } = req.body || {};
  if (typeof token !== "string" || !token || typeof password !== "string" || password.length < 8 || password.length > 128) {
    res.status(400).json({ message: "Use a valid reset link and a password between 8 and 128 characters." }); return;
  }
  try {
    if (!(await resetPassword({ token, password }))) { res.status(400).json({ message: "This reset link is invalid or has expired." }); return; }
    res.json({ message: "Password updated. You can now log in." });
  } catch { res.status(500).json({ message: "Unable to reset your password right now." }); }
});

app.post("/api/auth/deactivate", requireAuth, async (req, res) => {
  if (!ensureDatabase(res)) return;
  try {
    if (!(await deactivateUser(req.auth.sub))) { res.status(404).json({ message: "Account not found." }); return; }
    res.json({ message: "Account deactivated. You can reactivate it from the login page." });
  } catch { res.status(500).json({ message: "Unable to deactivate this account right now." }); }
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  if (!ensureDatabase(res)) {
    return;
  }

  try {
    const user = await getUserById(req.auth.sub);
    if (!user) {
      res.status(404).json({ message: "User not found." });
      return;
    }

    res.json({ user });
  } catch (_error) {
    res.status(500).json({ message: "Unable to load user profile." });
  }
});

app.post("/api/payments/paystack/initialize", requireAuth, async (req, res) => {
  if (!ensureDatabase(res)) {
    return;
  }

  const { amount, method } = req.body || {};
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  const methodToChannels = {
    card: ["card"],
    bank: ["bank"],
    ussd: ["ussd"],
    transfer: ["bank_transfer"],
    mobile_money: ["mobile_money"]
  };

  try {
    const user = await getUserById(req.auth.sub);

    if (!user) {
      res.status(404).json({ message: "User not found." });
      return;
    }

    if (!paystackSecret) {
      res.status(503).json({
        message: "PAYSTACK_SECRET_KEY is not configured on the server."
      });
      return;
    }

    const normalizedAmount = Number(amount);
    if (!Number.isFinite(normalizedAmount) || normalizedAmount < 100) {
      res.status(400).json({ message: "Minimum deposit is NGN 100." });
      return;
    }
    const normalizedMethod = String(method || "card").toLowerCase();
    const channels = methodToChannels[normalizedMethod];
    if (!channels) {
      res.status(400).json({ message: "Unsupported deposit method." });
      return;
    }

    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: user.email,
        amount: Math.round(normalizedAmount * 100),
        callback_url: process.env.PAYSTACK_CALLBACK_URL || "http://localhost:5173/",
        channels,
        metadata: {
          source: "PulseBet deposit",
          userId: user.id,
          depositMethod: normalizedMethod
        }
      })
    });

    const payload = await response.json();

    if (!response.ok || !payload.status) {
      res.status(502).json({
        message: payload.message || "Paystack initialization failed."
      });
      return;
    }

    res.json({
      authorization_url: payload.data.authorization_url,
      access_code: payload.data.access_code,
      reference: payload.data.reference
    });
  } catch (_error) {
    res.status(502).json({ message: "Unable to reach Paystack right now." });
  }
});

app.get("/api/payments/paystack/verify/:reference", requireAuth, async (req, res) => {
  if (!ensureDatabase(res)) {
    return;
  }

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  const reference = String(req.params.reference || "").trim();

  if (!paystackSecret) {
    res.status(503).json({
      message: "PAYSTACK_SECRET_KEY is not configured on the server."
    });
    return;
  }

  if (!reference) {
    res.status(400).json({ message: "Payment reference is required." });
    return;
  }

  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: {
        Authorization: `Bearer ${paystackSecret}`
      }
    });
    const payload = await response.json();

    if (!response.ok || !payload.status) {
      res.status(502).json({ message: payload.message || "Unable to verify transaction." });
      return;
    }

    const data = payload.data || {};
    res.json({
      status: data.status,
      reference: data.reference,
      amount: typeof data.amount === "number" ? data.amount / 100 : null,
      paidAt: data.paid_at || null,
      channel: data.channel || null,
      currency: data.currency || "NGN",
      message: data.status === "success" ? "Deposit successful." : `Deposit status: ${data.status || "pending"}`
    });
  } catch (_error) {
    res.status(502).json({ message: "Unable to verify Paystack transaction right now." });
  }
});


app.post("/api/bets/place", async (req, res) => {
  if (!ensureDatabase(res)) {
    return;
  }

  const { picks, stake, betType } = req.body || {};
  const normalizedPicks = Array.isArray(picks) ? picks : [];
  const normalizedStake = Math.max(100, Number(stake) || 0);
  const normalizedBetType = betType === "single" ? "single" : "multiple";

  if (!normalizedPicks.length) {
    res.status(400).json({ message: "Add at least one selection before placing a bet." });
    return;
  }

  if (normalizedStake < 100) {
    res.status(400).json({ message: "Minimum stake is NGN 100." });
    return;
  }

  const normalizedPickPayload = normalizedPicks.map((pick) => ({
    id: String(pick.id || ""),
    match: String(pick.match || "Unknown Match"),
    market: String(pick.market || "Unknown Market"),
    league: String(pick.league || "Unknown League"),
    sport: String(pick.sport || "Unknown Sport"),
    kickoff: String(pick.kickoff || "TBD"),
    label: String(pick.label || "Selection"),
    price: Number(pick.price) || 1
  }));

    const multipleOdds = normalizedPickPayload.reduce((total, pick) => total * pick.price, 1);
  const totalOdds = normalizedBetType === "multiple"
    ? multipleOdds
    : normalizedPickPayload.reduce((sum, pick) => sum + pick.price, 0);
  const totalStake = normalizedBetType === "multiple"
    ? normalizedStake
    : normalizedStake * normalizedPickPayload.length;
  const potentialReturn = normalizedBetType === "multiple"
    ? multipleOdds * normalizedStake
    : normalizedPickPayload.reduce((sum, pick) => sum + (pick.price * normalizedStake), 0);
  const bonusRate = getBetBonusRate(normalizedBetType, normalizedPickPayload.length);
  const bonusAmount = potentialReturn * (bonusRate / 100);
  const totalPayout = potentialReturn + bonusAmount;

  let userId = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    try {
      const auth = verifyAuthToken(authHeader.slice(7));
      userId = auth?.sub || null;
    } catch (_error) {
      userId = null;
    }
  }

  try {
    const ticket = await Bet.create({
      ticketId: `PB-${Date.now()}`,
      userId,
      picks: normalizedPickPayload,
      picksCount: normalizedPickPayload.length,
      betType: normalizedBetType,
      stake: normalizedStake,
      totalStake,
      totalOdds: Number(totalOdds.toFixed(2)),
      potentialReturn: Number(potentialReturn.toFixed(2)),
      bonusRate,
      bonusAmount: Number(bonusAmount.toFixed(2)),
      totalPayout: Number(totalPayout.toFixed(2))
    });

    res.status(201).json({
      message: "Bet placed successfully.",
      ticket: {
        id: ticket._id.toString(),
        ticketId: ticket.ticketId,
        picksCount: ticket.picksCount,
        betType: ticket.betType,
        stake: ticket.stake,
        totalStake: ticket.totalStake,
        totalOdds: ticket.totalOdds,
        potentialReturn: ticket.potentialReturn,
        bonusRate: ticket.bonusRate,
        bonusAmount: ticket.bonusAmount,
        totalPayout: ticket.totalPayout,
        createdAt: ticket.createdAt
      }
    });
  } catch (_error) {
    res.status(500).json({ message: "Unable to place bet right now." });
  }
});

app.use(express.static(clientDistPath));

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    next();
    return;
  }

  res.sendFile(path.join(clientDistPath, "index.html"));
});

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});

connectToDatabase()
  .then(() => {
    databaseReady = true;
    console.log("MongoDB connected");
  })
  .catch((error) => {
    databaseReady = false;
    console.error("MongoDB unavailable, continuing with public feed routes only:", error.message);
  });









