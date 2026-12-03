export const featuredBets = [
  {
    id: "fb-1",
    title: "Weekend Treble",
    description: "Three favorites combined into one higher-return slip.",
    returnText: "Potential return x4.8",
    accent: "sunrise"
  },
  {
    id: "fb-2",
    title: "Courtside Combo",
    description: "NBA spread plus player points special.",
    returnText: "Boosted by 22%",
    accent: "field"
  },
  {
    id: "fb-3",
    title: "Late Night Goals",
    description: "Over 2.5 goals across two European fixtures.",
    returnText: "Popular with live bettors",
    accent: "ember"
  }
];

export const fallbackFixtures = [
  {
    id: "fixture-1",
    league: "Premier League",
    sport: "Football",
    kickoff: "Today, 19:30",
    match: "Arsenal vs Chelsea",
    market: "Match Winner",
    odds: { Home: 1.82, Draw: 3.55, Away: 4.2 },
    trend: "+18% slips on Arsenal",
    boost: "Same Game Boost",
    status: "Pre-match"
  },
  {
    id: "fixture-2",
    league: "La Liga",
    sport: "Football",
    kickoff: "Today, 21:00",
    match: "Barcelona vs Sevilla",
    market: "Goals Over/Under 2.5",
    odds: { Over: 1.74, Under: 2.06 },
    trend: "Goals market heating up",
    boost: "Early Payout",
    status: "Pre-match"
  },
  {
    id: "fixture-3",
    league: "NBA",
    sport: "Basketball",
    kickoff: "Tonight, 02:00",
    match: "Lakers vs Celtics",
    market: "Spread",
    odds: { "LAL -3.5": 1.91, "BOS +3.5": 1.91 },
    trend: "Balanced action on both sides",
    boost: "Flash Odds",
    status: "Pre-match"
  },
  {
    id: "fixture-4",
    league: "UCL",
    sport: "Football",
    kickoff: "Tomorrow, 20:00",
    match: "Inter vs Bayern",
    market: "Both Teams To Score",
    odds: { Yes: 1.68, No: 2.12 },
    trend: "Sharp money on BTTS",
    boost: "Acca Insurance",
    status: "Pre-match"
  }
];

export const stats = {
  activeUsers: "24.8k",
  liveMarkets: 312,
  payoutTime: "< 5 min",
  boostedOdds: 18,
  depositMethod: "Paystack"
};

export const sportsSelections = [
  { id: "football", name: "Football", competitions: 124, featured: true },
  { id: "basketball", name: "Basketball", competitions: 42, featured: true },
  { id: "tennis", name: "Tennis", competitions: 31, featured: false },
  { id: "baseball", name: "Baseball", competitions: 16, featured: false },
  { id: "mma", name: "MMA", competitions: 12, featured: false },
  { id: "esports", name: "eSports", competitions: 28, featured: true },
  { id: "handball", name: "Handball", competitions: 14, featured: false },
  { id: "hockey", name: "Ice Hockey", competitions: 18, featured: false }
];

export const virtualGames = [
  {
    id: "virtual-football",
    title: "Virtual Football League",
    description: "Fast-cycle football fixtures with instant settlement and live-style odds.",
    cadence: "Every 3 minutes",
    category: "Football",
    homeTeam: "Pulse FC",
    awayTeam: "Metro United",
    jackpot: 18000000
  },
  {
    id: "virtual-football-night-cup",
    title: "Virtual Night Cup",
    description: "A fast, floodlit cup match with live score updates from kickoff to full time.",
    cadence: "Every 4 minutes",
    category: "Football",
    homeTeam: "Lagos Lions",
    awayTeam: "Abuja Warriors",
    jackpot: 11200000
  },
  {
    id: "virtual-football-rivals",
    title: "Virtual City Rivals",
    description: "A high-tempo rivalry match with goal-by-goal action and a final result.",
    cadence: "Every 5 minutes",
    category: "Football",
    homeTeam: "Harbor United",
    awayTeam: "Capital Rovers",
    jackpot: 8750000
  },
  {
    id: "virtual-racing",
    title: "Virtual Horse Racing",
    description: "Broadcast-style horse racing cards with boosted exotic markets.",
    cadence: "Every 5 minutes",
    category: "Racing",
    runners: ["Rapid Comet", "Gold Flash", "Storm Chaser", "Blue Ember", "Lucky Strike"],
    jackpot: 9500000
  },
  {
    id: "virtual-racing-night-sprint",
    title: "Virtual Night Sprint",
    description: "A short-track race with five runners and a live-moving leaderboard.",
    cadence: "Every 3 minutes",
    category: "Racing",
    runners: ["Midnight Jet", "Silver Arrow", "Track Phantom", "Neon Dash", "Fast Lane"],
    jackpot: 7800000
  },
  {
    id: "virtual-racing-grand-prix",
    title: "Virtual Derby Classic",
    description: "A full-field derby race where positions can change before the finish.",
    cadence: "Every 6 minutes",
    category: "Racing",
    runners: ["Apex One", "Redline", "Blue Shift", "Turbo Nova", "Pole Star"],
    jackpot: 13600000
  },
  {
    id: "virtual-basketball",
    title: "Virtual Hoops Arena",
    description: "Quick basketball simulations built for in-play style picks and totals.",
    cadence: "Every 4 minutes",
    category: "Basketball",
    homeTeam: "Metro Hoops",
    awayTeam: "City Five",
    jackpot: 12300000
  },
  {
    id: "virtual-basketball-street",
    title: "Virtual Streetball 3×3",
    description: "A shorter streetball showdown with quick scoring runs and a sudden-death finish.",
    cadence: "Every 3 minutes",
    category: "Basketball",
    homeTeam: "Mainland Five",
    awayTeam: "Island Towers",
    jackpot: 9200000
  },
  {
    id: "virtual-basketball-finals",
    title: "Virtual Hoops Finals",
    description: "Four-quarter basketball action with a live scoreboard and overtime if needed.",
    cadence: "Every 5 minutes",
    category: "Basketball",
    homeTeam: "Atlantic Giants",
    awayTeam: "Metro Kings",
    jackpot: 15800000
  },
  {
    id: "virtual-tennis-tour",
    title: "Virtual Tennis Tour",
    description: "Quick best-of-three tennis matches with point-by-point set updates.",
    cadence: "Every 3 minutes",
    category: "Tennis",
    homeTeam: "Jade Court",
    awayTeam: "Ace Point",
    jackpot: 8400000
  },
  {
    id: "virtual-cricket-five-over",
    title: "Virtual Cricket Five-Over",
    description: "Two compact innings with over-by-over runs and wickets.",
    cadence: "Every 4 minutes",
    category: "Cricket",
    homeTeam: "Coastal Strikers",
    awayTeam: "Metro Blazers",
    jackpot: 7600000
  },
  {
    id: "virtual-ice-hockey",
    title: "Virtual Ice Hockey",
    description: "Three fast periods with live goals and a sudden-death finish if tied.",
    cadence: "Every 4 minutes",
    category: "Ice Hockey",
    homeTeam: "Northern Lights",
    awayTeam: "Harbor Wolves",
    jackpot: 9100000
  },
  {
    id: "virtual-volleyball",
    title: "Virtual Volleyball Showdown",
    description: "A best-of-three quick-set match with every rally on the scoreboard.",
    cadence: "Every 3 minutes",
    category: "Volleyball",
    homeTeam: "Coast Spikers",
    awayTeam: "Metro Aces",
    jackpot: 8800000
  }
];
