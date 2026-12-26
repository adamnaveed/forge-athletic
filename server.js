'use strict';
const openDb = require('./src/db');
const views = require('./src/views');
const { createApp, mountAuth, mountContact, clean } = require('./lib/app');
const { requireUser } = require('./lib/auth');
const { today, addDays, isISODate, weekday } = require('./lib/dates');

const db = openDb();
const app = createApp({ root: __dirname, db });

const q = {
  plans: db.prepare('SELECT * FROM plans ORDER BY price_cents'),
  plan: db.prepare('SELECT * FROM plans WHERE slug = ?'),
  coaches: db.prepare('SELECT * FROM coaches ORDER BY id'),
  membership: db.prepare(`SELECT m.*, p.name AS plan_name, p.slug, p.price_cents, p.classes_per_week FROM memberships m JOIN plans p ON p.id = m.plan_id WHERE m.user_id = ? AND m.status = 'active'`),
  endMembership: db.prepare(`UPDATE memberships SET status = 'cancelled', ended_at = date('now') WHERE user_id = ? AND status = 'active'`),
  addMembership: db.prepare('INSERT INTO memberships (user_id, plan_id) VALUES (?, ?)'),
  classesOn: db.prepare(`SELECT c.*, co.name AS coach,
      (SELECT COUNT(*) FROM class_bookings b WHERE b.class_id = c.id AND b.date = ?) AS booked,
      (SELECT b.id FROM class_bookings b WHERE b.class_id = c.id AND b.date = ? AND b.user_id = ?) AS my_booking
    FROM classes c JOIN coaches co ON co.id = c.coach_id WHERE c.weekday = ? ORDER BY c.start_time`),
  classById: db.prepare('SELECT * FROM classes WHERE id = ?'),
  bookedCount: db.prepare('SELECT COUNT(*) AS n FROM class_bookings WHERE class_id = ? AND date = ?'),
  weekCount: db.prepare('SELECT COUNT(*) AS n FROM class_bookings WHERE user_id = ? AND date BETWEEN ? AND ?'),
  everCount: db.prepare('SELECT COUNT(*) AS n FROM class_bookings WHERE user_id = ?'),
  insertBooking: db.prepare('INSERT INTO class_bookings (user_id, class_id, date) VALUES (?, ?, ?)'),
  myBookings: db.prepare(`SELECT b.id, b.date, c.name, c.start_time, c.minutes, c.room, c.kind, co.name AS coach FROM class_bookings b
      JOIN classes c ON c.id = b.class_id JOIN coaches co ON co.id = c.coach_id WHERE b.user_id = ? ORDER BY b.date, c.start_time`),
  oneBooking: db.prepare('SELECT b.*, c.start_time FROM class_bookings b JOIN classes c ON c.id = b.class_id WHERE b.id = ? AND b.user_id = ?'),
  deleteBooking: db.prepare('DELETE FROM class_bookings WHERE id = ? AND user_id = ?'),
};

const nowHM = () => new Date().toTimeString().slice(0, 5);
const weekBounds = (date) => { const wd = (weekday(date) + 6) % 7; const mon = addDays(date, -wd); return [mon, addDays(mon, 6)]; };
const weekDays = () => Array.from({ length: 7 }, (_, i) => addDays(today(), i));

function sessionsFor(date, userId) {
  return q.classesOn.all(date, date, userId ?? -1, weekday(date)).map((c) => ({
    ...c, spots: c.capacity - c.booked, started: date === today() && c.start_time <= nowHM(),
  }));
}

// Membership rules: plan's weekly allowance, or one free trial class without a plan.
function bookingAllowance(userId, date) {
  const m = q.membership.get(userId);
  if (!m) return q.everCount.get(userId).n === 0 ? { ok: true, trial: true } : { ok: false, reason: 'Your free trial class is used. Choose a membership to keep booking.' };
  if (m.classes_per_week === null) return { ok: true };
  const [from, to] = weekBounds(date);
  const used = q.weekCount.get(userId, from, to).n;
  return used < m.classes_per_week ? { ok: true } : { ok: false, reason: `${m.plan_name} includes ${m.classes_per_week} classes a week and you've booked them all for that week.` };
}

app.get('/', (req, res) => {
  const t = today();
  res.send(views.home(req.ctx({ plans: q.plans.all(), coaches: q.coaches.all(), todays: sessionsFor(t, req.user?.id).filter((s) => !s.started).slice(0, 4) })));
});

app.get('/classes', (req, res) => {
  const days = weekDays();
  const firstOpen = sessionsFor(days[0], null).some((x) => !x.started) ? days[0] : days[1];
  const date = days.includes(req.query.day) ? req.query.day : firstOpen;
  const kind = ['strength', 'conditioning', 'combat', 'mobility'].includes(req.query.kind) ? req.query.kind : null;
  const sessions = sessionsFor(date, req.user?.id).filter((s) => !kind || s.kind === kind);
  res.send(views.classes(req.ctx({ days, date, kind, sessions, membership: req.user ? q.membership.get(req.user.id) : null })));
});

app.post('/classes/book', requireUser, (req, res) => {
  const classId = Number(req.body.class_id);
  const date = clean(req.body.date, 10);
  const back = `/classes?day=${encodeURIComponent(date)}`;
  const c = q.classById.get(classId);
  if (!c || !isISODate(date) || !weekDays().includes(date) || weekday(date) !== c.weekday) {
    res.flash('error', 'That class isn\u2019t on the timetable.'); return res.redirect('/classes');
  }
  if (date === today() && c.start_time <= nowHM()) { res.flash('error', 'That class has already started.'); return res.redirect(back); }
  const allow = bookingAllowance(req.user.id, date);
  if (!allow.ok) { res.flash('error', allow.reason); return res.redirect(back); }
  db.exec('BEGIN IMMEDIATE');
  try {
    if (q.bookedCount.get(classId, date).n >= c.capacity) {
      db.exec('ROLLBACK'); res.flash('error', `${c.name} is full. Try another session.`); return res.redirect(back);
    }
    q.insertBooking.run(req.user.id, classId, date);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    if (String(e.message).includes('UNIQUE')) { res.flash('info', 'You\u2019re already booked on that class.'); return res.redirect(back); }
    throw e;
  }
  res.flash('success', `You\u2019re in: ${c.name} at ${c.start_time}.${allow.trial ? ' This is your free trial class.' : ''}`);
  res.redirect(back);
});

app.post('/bookings/:id/cancel', requireUser, (req, res) => {
  const b = q.oneBooking.get(Number(req.params.id), req.user.id);
  if (!b || b.date < today() || (b.date === today() && b.start_time <= nowHM())) res.flash('error', 'That class can\u2019t be cancelled.');
  else { q.deleteBooking.run(b.id, req.user.id); res.flash('info', 'Class cancelled and your spot released.'); }
  res.redirect(req.body.back === 'classes' ? `/classes?day=${b ? b.date : ''}` : '/account');
});

app.get('/membership', (req, res) => {
  res.send(views.membership(req.ctx({ plans: q.plans.all(), membership: req.user ? q.membership.get(req.user.id) : null })));
});

app.post('/membership', requireUser, (req, res) => {
  const plan = q.plan.get(clean(req.body.plan, 20));
  if (!plan) { res.flash('error', 'Please choose a plan.'); return res.redirect('/membership'); }
  const current = q.membership.get(req.user.id);
  if (current && current.plan_id === plan.id) { res.flash('info', `You\u2019re already on ${plan.name}.`); return res.redirect('/account'); }
  q.endMembership.run(req.user.id);
  q.addMembership.run(req.user.id, plan.id);
  res.flash('success', `${current ? 'Switched to' : 'Welcome to'} ${plan.name}. (Demo site: no payment is taken.)`);
  res.redirect('/account');
});

app.post('/membership/cancel', requireUser, (req, res) => {
  q.endMembership.run(req.user.id);
  res.flash('info', 'Your membership is cancelled. You can rejoin any time.');
  res.redirect('/account');
});

app.get('/coaches', (req, res) => res.send(views.coaches(req.ctx({ coaches: q.coaches.all() }))));
app.get('/about', (req, res) => res.send(views.about(req.ctx())));

app.get('/account', requireUser, (req, res) => {
  const all = q.myBookings.all(req.user.id);
  const t = today();
  const upcoming = all.filter((b) => b.date > t || (b.date === t && b.start_time > nowHM()));
  const past = all.filter((b) => !upcoming.includes(b));
  const weeks = Array.from({ length: 6 }, (_, i) => {
    const [from, to] = weekBounds(addDays(t, -7 * (5 - i)));
    return { from, count: past.filter((b) => b.date >= from && b.date <= to).length };
  });
  const membership = q.membership.get(req.user.id);
  const [wf, wt] = weekBounds(t);
  res.send(views.account(req.ctx({
    membership, upcoming, recent: past.slice(-5).reverse(), weeks,
    monthCount: past.filter((b) => b.date.slice(0, 7) === t.slice(0, 7)).length,
    total: past.length, weekUsed: all.filter((b) => b.date >= wf && b.date <= wt).length,
  })));
});

mountAuth(app, db, views);
mountContact(app, db, views, { topics: ['Membership question', 'Book a tour', 'Personal training', 'Corporate wellness', 'Something else'] });

app.use((req, res) => res.status(404).send(views.notFound(req.ctx())));
app.use((err, req, res, next) => { console.error(err); res.status(500).send('Something went wrong on our side. Please try again.'); });

const PORT = Number(process.env.PORT) || 3002;
if (require.main === module) app.listen(PORT, () => console.log(`Forge Athletic Club running at http://localhost:${PORT}`));
module.exports = app;
