'use strict';
const path = require('node:path');
const { openDb } = require('../lib/db');
const { hashPassword } = require('../lib/auth');
const { today, addDays, weekday } = require('../lib/dates');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  tagline TEXT NOT NULL,
  classes_per_week INTEGER,           -- NULL = unlimited
  perks TEXT NOT NULL,                -- newline separated
  highlight INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  started_at TEXT NOT NULL DEFAULT (date('now')),
  ended_at TEXT
);
CREATE TABLE IF NOT EXISTS coaches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, role TEXT NOT NULL, bio TEXT NOT NULL, specialties TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- strength | conditioning | combat | mobility
  coach_id INTEGER NOT NULL REFERENCES coaches(id),
  weekday INTEGER NOT NULL,           -- 0 = Sunday
  start_time TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  intensity INTEGER NOT NULL CHECK (intensity BETWEEN 1 AND 3),
  room TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS class_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES classes(id),
  date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, class_id, date)
);
CREATE INDEX IF NOT EXISTS cb_session ON class_bookings(class_id, date);
`;

const PLANS = [
  ['starter', 'Starter', 3900, 'Find your rhythm', 2, 'Two coached classes a week\nOpen gym 6am to 10pm\nOnboarding session with a coach\nApp workout log', 0],
  ['performance', 'Performance', 6900, 'Train with purpose', 5, 'Five coached classes a week\nOpen gym 24/7\nQuarterly body-composition scan\nTwo guest passes a month\n10% off coaching', 1],
  ['unlimited', 'Unlimited', 9900, 'All in, every day', null, 'Unlimited coached classes\nOpen gym 24/7\nMonthly one-to-one programming\nRecovery suite: sauna and cold plunge\nFour guest passes a month', 0],
];

const COACHES = [
  ['Marcus Hale', 'Head coach', 'Former national-level weightlifter. Marcus built our strength programme from the barbell up.', 'Olympic lifting, strength'],
  ['Inés Romero', 'Conditioning lead', 'Ex-rower who makes engine work feel like a game you want to win.', 'Conditioning, rowing'],
  ['Kofi Mensah', 'Combat coach', 'Twelve years in the ring. Teaches clean technique before hard rounds.', 'Boxing, footwork'],
  ['Hana Sato', 'Mobility and recovery', 'Physiotherapist and yoga teacher who keeps everyone training for the long run.', 'Mobility, yoga, rehab'],
];

// [name, kind, coachIndex, weekdays, time, minutes, capacity, intensity, room]
const CLASSES = [
  ['Engine HIIT', 'conditioning', 1, [1, 3, 5], '06:30', 45, 16, 3, 'Turf'],
  ['Strength Foundations', 'strength', 0, [1, 2, 3, 4, 5], '07:30', 60, 12, 2, 'Platform room'],
  ['Lunch Express', 'conditioning', 1, [2, 4], '12:15', 30, 14, 2, 'Turf'],
  ['Olympic Lifting', 'strength', 0, [2, 4], '18:00', 75, 10, 3, 'Platform room'],
  ['Mobility Flow', 'mobility', 3, [1, 3, 5], '18:30', 45, 18, 1, 'Studio'],
  ['Boxing Circuit', 'combat', 2, [1, 3, 5], '19:30', 50, 16, 3, 'Ring'],
  ['Team WOD', 'conditioning', 1, [6], '09:00', 60, 20, 3, 'Turf'],
  ['Barbell Club', 'strength', 0, [6], '10:30', 90, 12, 2, 'Platform room'],
  ['Recovery Yoga', 'mobility', 3, [0], '10:00', 60, 18, 1, 'Studio'],
  ['Sparring Fundamentals', 'combat', 2, [0], '11:30', 60, 12, 2, 'Ring'],
];

function seed(db) {
  const insPlan = db.prepare('INSERT INTO plans (slug, name, price_cents, tagline, classes_per_week, perks, highlight) VALUES (?, ?, ?, ?, ?, ?, ?)');
  PLANS.forEach((p) => insPlan.run(...p));
  const insCoach = db.prepare('INSERT INTO coaches (name, role, bio, specialties) VALUES (?, ?, ?, ?)');
  const coachIds = COACHES.map((c) => Number(insCoach.run(...c).lastInsertRowid));
  const insClass = db.prepare('INSERT INTO classes (name, kind, coach_id, weekday, start_time, minutes, capacity, intensity, room) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const [name, kind, ci, days, time, mins, cap, int, room] of CLASSES) {
    for (const d of days) insClass.run(name, kind, coachIds[ci], d, time, mins, cap, int, room);
  }

  const { lastInsertRowid: demo } = db.prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .run('Jordan Blake', 'demo@forgeathletic.test', hashPassword('forgedemo'), `${addDays(today(), -140)} 09:00:00`);
  db.prepare(`INSERT INTO memberships (user_id, plan_id, started_at) VALUES (?, (SELECT id FROM plans WHERE slug = 'performance'), ?)`)
    .run(demo, addDays(today(), -140));

  // Fill sessions over the past 4 weeks and next 7 days with other members' bookings.
  const all = db.prepare('SELECT * FROM classes').all();
  const insBooking = db.prepare('INSERT OR IGNORE INTO class_bookings (user_id, class_id, date) VALUES (?, ?, ?)');
  for (let d = -28; d < 8; d++) {
    const date = addDays(today(), d);
    for (const c of all.filter((x) => x.weekday === weekday(date))) {
      const fill = c.name === 'Boxing Circuit' || c.name === 'Team WOD' ? c.capacity : Math.floor(c.capacity * ((c.id * 7 + d * 3) % 9) / 10);
      for (let i = 0; i < fill; i++) db.prepare('INSERT INTO class_bookings (user_id, class_id, date) VALUES (NULL, ?, ?)').run(c.id, date);
    }
  }
  // The demo member's own history and upcoming classes.
  const mine = (name, offset) => {
    const date = addDays(today(), offset);
    const c = all.find((x) => x.name === name && x.weekday === weekday(date));
    if (c) insBooking.run(demo, c.id, date);
  };
  for (let d = -27; d < 0; d++) ['Strength Foundations', 'Mobility Flow', 'Olympic Lifting'].forEach((n) => (d % 3 === 0 ? mine(n, d) : null));
  for (const n of ['Strength Foundations', 'Olympic Lifting', 'Recovery Yoga']) {
    const d = [1, 2, 3, 4, 5, 6].find((o) => all.some((x) => x.name === n && x.weekday === weekday(addDays(today(), o))));
    if (d) mine(n, d);
  }
}

module.exports = () => openDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'forge-athletic.db'), SCHEMA, seed);
