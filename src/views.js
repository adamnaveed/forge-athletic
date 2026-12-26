'use strict';
const { html, raw } = require('../lib/html');
const { csrfField, field, select, formError, flashBox, honeypot } = require('../lib/forms');
const { fmt, money, today } = require('../lib/dates');

const NAV = [['/classes', 'Timetable'], ['/membership', 'Membership'], ['/coaches', 'Coaches'], ['/about', 'About'], ['/contact', 'Contact']];
const KINDS = { strength: 'Strength', conditioning: 'Conditioning', combat: 'Combat', mobility: 'Mobility' };
const gbp = (c) => money(c);

const logo = raw(`<svg class="logo-mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M4 8h32l-4 8H8z" fill="currentColor"/><path d="M10 20h20l-4 8H14z" fill="currentColor" opacity=".75"/><path d="M16 32h8l-2 4h-4z" fill="currentColor" opacity=".5"/></svg>`);

function layout(ctx, { title, body, bodyClass = '' }) {
  const { user, path, flash, csrf } = ctx;
  return `<!doctype html>${html`<html lang="en-GB">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title ? `${title} | Forge Athletic Club` : 'Forge Athletic Club | Strength & conditioning gym'}</title>
  <meta name="description" content="Coached strength, conditioning, boxing and mobility classes. Book classes online and manage your membership.">
  <link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/css/style.css">
  <script src="/js/site.js" defer></script>
</head>
<body class="${bodyClass}">
  <a class="skip" href="#main">Skip to content</a>
  <div class="topbar"><p>Your first coached class is free. <a href="/classes">Pick a session</a></p></div>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="brand" href="/" aria-label="Forge Athletic Club home">${logo}<span>FORGE<small>ATHLETIC CLUB</small></span></a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav"><span class="sr-only">Menu</span><span class="bars" aria-hidden="true"></span></button>
      <nav id="site-nav" class="site-nav" aria-label="Main">
        <ul>${NAV.map(([href, label]) => html`<li><a href="${href}" ${path === href ? raw('aria-current="page"') : ''}>${label}</a></li>`)}</ul>
        <div class="nav-account">
          ${user ? html`<a class="btn btn-outline btn-sm" href="/account">Dashboard</a><form method="post" action="/logout">${csrfField(csrf)}<button class="link-btn" type="submit">Log out</button></form>`
            : html`<a class="nav-login" href="/login">Member login</a><a class="btn btn-lime btn-sm" href="/signup">Join now</a>`}
        </div>
      </nav>
    </div>
  </header>
  <main id="main">
    ${flash ? html`<div class="wrap flash-wrap">${flashBox(flash)}</div>` : ''}
    ${raw(body)}
  </main>
  <footer class="site-footer">
    <div class="wrap footer-top">
      <p class="footer-big">No mirrors.<br>Just <span>work</span>.</p>
      <a class="btn btn-lime" href="/signup">Start training</a>
    </div>
    <div class="wrap footer-grid">
      <div><a class="brand" href="/">${logo}<span>FORGE<small>ATHLETIC CLUB</small></span></a><p>Unit 4, Foundry Yard<br>Eastbridge</p></div>
      <div><h2 class="footer-h">Hours</h2><p>Open gym 24/7 for members<br>Staffed 6am to 9pm</p></div>
      <div><h2 class="footer-h">Club</h2><ul class="footer-links">${NAV.map(([h, l]) => html`<li><a href="${h}">${l}</a></li>`)}</ul></div>
      <div><h2 class="footer-h">Contact</h2><p><a href="mailto:team@forgeathletic.example">team@forgeathletic.example</a><br>(555) 018-4410</p></div>
    </div>
    <div class="wrap footer-note">Forge Athletic Club is a fictional brand. Concept website built for a design and development portfolio.</div>
  </footer>
</body></html>`}`;
}

const intensity = (n) => html`<span class="intensity" aria-label="Intensity ${n} of 3">${[1, 2, 3].map((i) => html`<i class="${i <= n ? 'on' : ''}"></i>`)}</span>`;

function sessionCard(s, ctx, date) {
  const { user, csrf } = ctx;
  const full = s.spots <= 0;
  let action;
  if (s.my_booking) action = html`<form method="post" action="/bookings/${s.my_booking}/cancel">${csrfField(csrf)}<input type="hidden" name="back" value="classes"><span class="booked">Booked</span><button class="link-btn" type="submit">Cancel</button></form>`;
  else if (s.started) action = html`<span class="muted">Started</span>`;
  else if (full) action = html`<span class="full-tag">Full</span>`;
  else if (!user) action = html`<a class="btn btn-outline btn-sm" href="/login?next=${encodeURIComponent(`/classes?day=${date}`)}">Log in to book</a>`;
  else action = html`<form method="post" action="/classes/book">${csrfField(csrf)}<input type="hidden" name="class_id" value="${s.id}"><input type="hidden" name="date" value="${date}"><button class="btn btn-lime btn-sm" type="submit">Book</button></form>`;
  return html`<li class="session kind-${s.kind}${full && !s.my_booking ? ' is-full' : ''}">
    <div class="s-time"><strong>${s.start_time}</strong><span>${s.minutes} min</span></div>
    <div class="s-main">
      <span class="kind">${KINDS[s.kind]}</span>
      <h3>${s.name}</h3>
      <p>${s.coach} \u00b7 ${s.room}</p>
    </div>
    <div class="s-meta">${intensity(s.intensity)}<span class="spots">${full ? 'No spots left' : `${s.spots} of ${s.capacity} spots left`}</span>
      <span class="bar" aria-hidden="true"><i class="w-${Math.round((s.booked / s.capacity) * 20) * 5}"></i></span></div>
    <div class="s-action">${action}</div>
  </li>`;
}

function planCard(p, ctx, current) {
  const { user, csrf } = ctx;
  const isCurrent = current && current.slug === p.slug;
  return html`<article class="plan${p.highlight ? ' plan-hl' : ''}">
    ${p.highlight ? html`<span class="plan-flag">Most popular</span>` : ''}
    <h3>${p.name}</h3>
    <p class="plan-tag">${p.tagline}</p>
    <p class="plan-price"><strong>${gbp(p.price_cents)}</strong><span>/month</span></p>
    <ul class="ticks">${p.perks.split('\n').map((x) => html`<li>${x}</li>`)}</ul>
    ${isCurrent ? html`<span class="btn btn-block btn-disabled">Your current plan</span>`
      : user ? html`<form method="post" action="/membership">${csrfField(csrf)}<input type="hidden" name="plan" value="${p.slug}"><button class="btn btn-block ${p.highlight ? 'btn-lime' : 'btn-outline'}" type="submit">${current ? `Switch to ${p.name}` : `Choose ${p.name}`}</button></form>`
      : html`<a class="btn btn-block ${p.highlight ? 'btn-lime' : 'btn-outline'}" href="/signup?next=/membership">Choose ${p.name}</a>`}
  </article>`;
}

function home(ctx) {
  const { plans, coaches, todays } = ctx;
  return layout(ctx, { bodyClass: 'page-home', body: html`
<section class="hero">
  <div class="hero-bg" aria-hidden="true"></div>
  <div class="wrap hero-inner">
    <p class="eyebrow">Strength \u00b7 Conditioning \u00b7 Combat \u00b7 Mobility</p>
    <h1>Stronger<br>every <span>session.</span></h1>
    <p class="lede">Coached classes capped at 16, a platform room built for lifting, and a team that learns your name on day one.</p>
    <div class="actions"><a class="btn btn-lime" href="/classes">Book a free class</a><a class="btn btn-outline" href="/membership">See memberships</a></div>
  </div>
  <div class="wrap stats" aria-label="Forge in numbers">
    <div><strong>62</strong><span>coached classes a week</span></div>
    <div><strong>16</strong><span>max per class</span></div>
    <div><strong>24/7</strong><span>open gym for members</span></div>
    <div><strong>4.9</strong><span>average member rating</span></div>
  </div>
</section>

<section class="section today">
  <div class="wrap">
    <div class="section-head"><div><p class="eyebrow">Live timetable</p><h2>Still to come today</h2></div><a class="arrow-link" href="/classes">Full timetable \u2192</a></div>
    ${todays.length ? html`<ul class="session-list">${todays.map((s) => sessionCard(s, ctx, today()))}</ul>`
      : html`<p class="muted">That\u2019s a wrap for today. <a href="/classes">See tomorrow\u2019s sessions</a>.</p>`}
  </div>
</section>

<section class="section programs">
  <div class="wrap">
    <p class="eyebrow">Programmes</p>
    <h2>Four ways to train. One plan for you.</h2>
    <div class="program-grid">
      ${[['strength', 'Strength', 'Barbell technique, progressive overload, real numbers going up.'],
        ['conditioning', 'Conditioning', 'Intervals, sleds, rowers and the engine to last the whole game.'],
        ['combat', 'Combat', 'Boxing circuits and sparring fundamentals, coached by a former pro.'],
        ['mobility', 'Mobility', 'Flow, breath and recovery so you can keep training for decades.']]
        .map(([k, t, d], i) => html`<a class="program p-${k}" href="/classes?kind=${k}"><span class="num">0${i + 1}</span><h3>${t}</h3><p>${d}</p><span class="go">View classes \u2192</span></a>`)}
    </div>
  </div>
</section>

<section class="section split">
  <div class="wrap split-grid">
    <img src="/img/platform.jpg" alt="Barbell loaded on a lifting platform under a lime light strip">
    <div>
      <p class="eyebrow">The space</p>
      <h2>Built for lifting. Kept for training.</h2>
      <p>Eight competition platforms, calibrated plates, a 40-metre sled turf, a boxing ring and a quiet mobility studio. No machines lined up facing a wall of TVs.</p>
      <ul class="ticks">
        <li>Coach-designed programmes logged in the app</li>
        <li>Body-composition scans each quarter</li>
        <li>Sauna and cold plunge recovery suite</li>
      </ul>
    </div>
  </div>
</section>

<section class="section pricing-preview">
  <div class="wrap">
    <div class="section-head"><div><p class="eyebrow">Membership</p><h2>Simple plans. Cancel any time.</h2></div><a class="arrow-link" href="/membership">Compare plans \u2192</a></div>
    <div class="plan-grid">${plans.map((p) => planCard(p, ctx, null))}</div>
  </div>
</section>

<section class="section coaches-strip">
  <div class="wrap">
    <div class="section-head"><div><p class="eyebrow">Coaches</p><h2>Coached, not counted.</h2></div><a class="arrow-link" href="/coaches">Meet the team \u2192</a></div>
    <ul class="coach-grid">${coaches.map((c, i) => html`<li class="coach"><span class="coach-portrait c${i}" aria-hidden="true">${c.name.split(' ').map((w) => w[0]).join('')}</span><h3>${c.name}</h3><p>${c.role}</p></li>`)}</ul>
  </div>
</section>

<section class="quote-band">
  <div class="wrap">
    <blockquote><p>\u201cI came for a free class and stayed for the people. Eight months in, I deadlifted my bodyweight twice over.\u201d</p><footer>Priya N., member since 2025</footer></blockquote>
  </div>
</section>` .s });
}

function classes(ctx) {
  const { days, date, kind, sessions, membership, user } = ctx;
  const qs = (d, k) => `/classes?day=${d}${k ? `&kind=${k}` : ''}`;
  return layout(ctx, { title: 'Timetable', body: html`
<section class="page-hero">
  <div class="wrap">
    <p class="eyebrow">Timetable</p><h1>Book your next session</h1>
    <p class="lede">Classes open for booking 7 days ahead. ${user ? (membership ? `You're on ${membership.plan_name}.` : 'Your first class is free.') : 'Log in to book. Your first class is free.'}</p>
  </div>
</section>
<section class="wrap timetable">
  <nav class="day-tabs" aria-label="Choose a day">
    ${days.map((d) => html`<a class="day-tab${d === date ? ' active' : ''}" href="${qs(d, kind)}" ${d === date ? raw('aria-current="date"') : ''}><span>${d === days[0] ? 'Today' : fmt(d, { weekday: 'short' })}</span><strong>${fmt(d, { day: 'numeric' })}</strong></a>`)}
  </nav>
  <nav class="filters" aria-label="Filter by type">
    <a class="filter${!kind ? ' active' : ''}" href="${qs(date, null)}">All</a>
    ${Object.entries(KINDS).map(([k, l]) => html`<a class="filter${kind === k ? ' active' : ''}" href="${qs(date, k)}">${l}</a>`)}
  </nav>
  <h2 class="day-title">${fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
  ${sessions.length ? html`<ul class="session-list">${sessions.map((s) => sessionCard(s, ctx, date))}</ul>`
    : html`<p class="empty">No ${kind ? KINDS[kind].toLowerCase() + ' ' : ''}classes on this day. Try another day.</p>`}
  <p class="legend">Intensity: ${intensity(1)} easy going ${intensity(2)} moderate ${intensity(3)} hard</p>
</section>` .s });
}

function membership(ctx) {
  const { plans, membership: current } = ctx;
  const rows = [['Coached classes a week', '2', '5', 'Unlimited'], ['Open gym', '6am to 10pm', '24/7', '24/7'], ['Body-composition scan', '\u2014', 'Quarterly', 'Monthly'],
    ['One-to-one programming', '\u2014', '\u2014', 'Monthly'], ['Recovery suite', '\u2014', '\u2014', 'Included'], ['Guest passes', '\u2014', '2 a month', '4 a month']];
  return layout(ctx, { title: 'Membership', body: html`
<section class="page-hero center">
  <div class="wrap"><p class="eyebrow">Membership</p><h1>Pick a plan. Change it any time.</h1><p class="lede mx">No joining fee and no lock-in. Every plan starts with a free coached class and an onboarding session.</p></div>
</section>
<section class="wrap"><div class="plan-grid">${plans.map((p) => planCard(p, ctx, current))}</div></section>
<section class="section wrap">
  <h2>Compare plans</h2>
  <div class="table-wrap"><table class="compare">
    <thead><tr><th scope="col">Feature</th>${plans.map((p) => html`<th scope="col">${p.name}</th>`)}</tr></thead>
    <tbody>${rows.map(([f, ...v]) => html`<tr><th scope="row">${f}</th>${v.map((x) => html`<td>${x}</td>`)}</tr>`)}</tbody>
  </table></div>
</section>
<section class="section wrap faq">
  <h2>Questions</h2>
  ${[['Can I freeze my membership?', 'Yes, for up to 8 weeks a year for travel or injury, at no cost.'],
     ['Is there a contract?', 'No. Plans roll monthly and you can cancel from your dashboard.'],
     ['I\u2019ve never lifted. Is that OK?', 'Most members hadn\u2019t. Strength Foundations is built for day one, and every coach scales each session.'],
     ['Do you offer student or NHS rates?', 'Yes, 20% off any plan with valid ID. Ask at the front desk.']]
    .map(([qq, a]) => html`<details><summary>${qq}</summary><p>${a}</p></details>`)}
</section>` .s });
}

function coaches(ctx) {
  return layout(ctx, { title: 'Coaches', body: html`
<section class="page-hero"><div class="wrap"><p class="eyebrow">Coaches</p><h1>The team in your corner</h1><p class="lede">Every coach is qualified to Level 3 or above and coaches at least four classes a week, so you see the same faces.</p></div></section>
<section class="wrap coach-list">
  ${ctx.coaches.map((c, i) => html`<article class="coach-card">
    <span class="coach-portrait big c${i}" aria-hidden="true">${c.name.split(' ').map((w) => w[0]).join('')}</span>
    <div><p class="eyebrow">${c.role}</p><h2>${c.name}</h2><p>${c.bio}</p>
    <ul class="chips">${c.specialties.split(', ').map((s) => html`<li>${s}</li>`)}</ul></div>
  </article>`)}
</section>
<section class="section wrap center"><a class="btn btn-lime" href="/classes">Train with the team</a></section>` .s });
}

function about(ctx) {
  return layout(ctx, { title: 'About', body: html`
<section class="page-hero"><div class="wrap"><p class="eyebrow">About Forge</p><h1>An old foundry. A new kind of gym.</h1></div></section>
<section class="wrap split-grid about">
  <div class="prose">
    <p class="lede">Forge opened in 2022 inside a Victorian iron foundry in Eastbridge. We kept the crane rails and the brick, and filled the floor with platforms, turf and a ring.</p>
    <p>We wanted a gym that felt like a team: small coached classes, coaches who track your progress, and members who cheer for each other\u2019s first pull-up as loudly as a record lift.</p>
    <h2>How we coach</h2>
    <ol class="steps">
      <li><strong>Assess.</strong> A 45-minute onboarding to see how you move and what you want.</li>
      <li><strong>Program.</strong> Classes follow 6-week blocks, so every session builds on the last.</li>
      <li><strong>Progress.</strong> Your lifts and scans are logged, and we review them with you each quarter.</li>
    </ol>
  </div>
  <img src="/img/turf.jpg" alt="Sled on the turf track with lime lane markings">
</section>
<section class="stats wrap stats-light">
  <div><strong>2022</strong><span>doors opened</span></div><div><strong>1,100</strong><span>members</span></div><div><strong>8</strong><span>lifting platforms</span></div><div><strong>40m</strong><span>sled track</span></div>
</section>` .s });
}

function contact(ctx) {
  const { values: v, errors: e, csrf, topics } = ctx;
  return layout(ctx, { title: 'Contact', body: html`
<section class="page-hero"><div class="wrap"><p class="eyebrow">Contact</p><h1>Talk to the team</h1><p class="lede">Questions about membership, a tour or personal training. We reply the same day.</p></div></section>
<section class="wrap contact-grid">
  <form class="panel form" method="post" action="/contact" novalidate>
    ${csrfField(csrf)}${honeypot()}${formError(e)}
    <div class="form-row">
      ${field({ label: 'Name', name: 'name', value: v.name, error: e.name, required: true, autocomplete: 'name' })}
      ${field({ label: 'Email', name: 'email', type: 'email', value: v.email, error: e.email, required: true, autocomplete: 'email' })}
    </div>
    ${select({ label: 'Topic', name: 'topic', options: [['', 'Choose a topic'], ...topics], value: v.topic, error: e.topic })}
    ${field({ label: 'Message', name: 'body', type: 'textarea', value: v.body, error: e.body, required: true })}
    <button class="btn btn-lime" type="submit">Send message</button>
  </form>
  <aside class="panel info">
    <h2>Find us</h2><p>Unit 4, Foundry Yard<br>Eastbridge</p>
    <h2>Staffed hours</h2><p>Mon to Fri 6am to 9pm<br>Sat and Sun 8am to 4pm</p>
    <h2>Call</h2><p>(555) 018-4410</p>
    <img src="/img/turf.jpg" alt="" class="info-img">
  </aside>
</section>` .s });
}

function authShell(ctx, { title, heading, intro, form, alt }) {
  return layout(ctx, { title, bodyClass: 'page-auth', body: html`<section class="auth">
  <div class="auth-side" aria-hidden="true"><p>Day one<br>starts <span>here.</span></p></div>
  <div class="auth-card panel"><h1>${heading}</h1><p class="muted">${intro}</p>${raw(form)}<p class="auth-alt">${raw(alt)}</p></div>
</section>` .s });
}

function login(ctx) {
  const { values: v, errors: e, csrf, next } = ctx;
  return authShell(ctx, { title: 'Member login', heading: 'Member login', intro: 'Book classes, manage your plan and track your training.',
    form: html`<form class="form" method="post" action="/login" novalidate>${csrfField(csrf)}${next ? html`<input type="hidden" name="next" value="${next}">` : ''}${formError(e)}
      ${field({ label: 'Email', name: 'email', type: 'email', value: v.email, required: true, autocomplete: 'email' })}
      ${field({ label: 'Password', name: 'password', type: 'password', required: true, autocomplete: 'current-password' })}
      <button class="btn btn-lime btn-block" type="submit">Log in</button>
      <p class="hint center">Demo member: demo@forgeathletic.test / forgedemo</p></form>`.s,
    alt: html`New to Forge? <a href="/signup${next ? `?next=${encodeURIComponent(next)}` : ''}">Create an account</a>`.s });
}

function signup(ctx) {
  const { values: v, errors: e, csrf, next } = ctx;
  return authShell(ctx, { title: 'Join', heading: 'Create your account', intro: 'Free to join. Book your free class, then pick a plan when you\u2019re ready.',
    form: html`<form class="form" method="post" action="/signup" novalidate>${csrfField(csrf)}${next ? html`<input type="hidden" name="next" value="${next}">` : ''}${formError(e)}
      ${field({ label: 'Full name', name: 'name', value: v.name, error: e.name, required: true, autocomplete: 'name' })}
      ${field({ label: 'Email', name: 'email', type: 'email', value: v.email, error: e.email, required: true, autocomplete: 'email' })}
      ${field({ label: 'Password', name: 'password', type: 'password', error: e.password, required: true, autocomplete: 'new-password', hint: 'At least 8 characters.' })}
      <button class="btn btn-lime btn-block" type="submit">Create account</button></form>`.s,
    alt: html`Already a member? <a href="/login">Log in</a>`.s });
}

function account(ctx) {
  const { user, csrf, membership: m, upcoming, recent, weeks, monthCount, total, weekUsed } = ctx;
  const max = Math.max(4, ...weeks.map((w) => w.count));
  return layout(ctx, { title: 'Dashboard', body: html`
<section class="page-hero compact">
  <div class="wrap dash-head">
    <div><p class="eyebrow">Member dashboard</p><h1>Let\u2019s go, ${user.name.split(' ')[0]}.</h1></div>
    <a class="btn btn-lime" href="/classes">Book a class</a>
  </div>
</section>
<section class="wrap dash-stats">
  <div class="panel stat"><span>This month</span><strong>${monthCount}</strong><em>classes attended</em></div>
  <div class="panel stat"><span>All time</span><strong>${total}</strong><em>sessions logged</em></div>
  <div class="panel stat"><span>This week</span><strong>${weekUsed}${m && m.classes_per_week ? html`<small>/${m.classes_per_week}</small>` : ''}</strong><em>${m ? (m.classes_per_week ? 'of your weekly classes' : 'unlimited plan') : 'free trial'}</em></div>
  <div class="panel stat chart-card"><span>Last 6 weeks</span>
    <div class="chart" role="img" aria-label="Classes per week: ${weeks.map((w) => w.count).join(', ')}">${weeks.map((w) => html`<div class="col"><i class="h-${Math.round((w.count / max) * 20) * 5}"></i><b>${w.count}</b></div>`)}</div>
  </div>
</section>
<section class="wrap dash-grid">
  <div>
    <h2>Upcoming classes</h2>
    ${upcoming.length ? html`<ul class="mini-list">${upcoming.map((b) => html`<li><div class="mini-date"><strong>${fmt(b.date, { day: 'numeric' })}</strong><span>${fmt(b.date, { weekday: 'short' })}</span></div>
      <div class="mini-main"><h3>${b.name}</h3><p>${b.start_time} \u00b7 ${b.minutes} min \u00b7 ${b.coach} \u00b7 ${b.room}</p></div>
      <form method="post" action="/bookings/${b.id}/cancel">${csrfField(csrf)}<button class="link-btn" type="submit">Cancel</button></form></li>`)}</ul>`
      : html`<div class="panel empty-panel"><p>Nothing booked yet.</p><a class="btn btn-outline btn-sm" href="/classes">Browse the timetable</a></div>`}
    <h2>Recent sessions</h2>
    ${recent.length ? html`<ul class="mini-list past">${recent.map((b) => html`<li><div class="mini-date"><strong>${fmt(b.date, { day: 'numeric' })}</strong><span>${fmt(b.date, { month: 'short' })}</span></div><div class="mini-main"><h3>${b.name}</h3><p>${b.coach}</p></div><span class="done-tag">Done</span></li>`)}</ul>`
      : html`<p class="muted">Your completed sessions will show here.</p>`}
  </div>
  <aside>
    <div class="panel member-card">
      <p class="eyebrow">Membership</p>
      ${m ? html`<h2>${m.plan_name}</h2><p class="plan-price"><strong>${gbp(m.price_cents)}</strong><span>/month</span></p>
        <dl><div><dt>Member since</dt><dd>${fmt(m.started_at, { day: 'numeric', month: 'long', year: 'numeric' })}</dd></div><div><dt>Classes</dt><dd>${m.classes_per_week ? `${m.classes_per_week} a week` : 'Unlimited'}</dd></div></dl>
        <a class="btn btn-outline btn-block" href="/membership">Change plan</a>
        <form method="post" action="/membership/cancel">${csrfField(csrf)}<button class="link-btn danger" type="submit">Cancel membership</button></form>`
      : html`<h2>No plan yet</h2><p class="muted">You can book one free class. Pick a plan to keep training.</p><a class="btn btn-lime btn-block" href="/membership">See plans</a>`}
    </div>
  </aside>
</section>` .s });
}

function notFound(ctx) {
  return layout(ctx, { title: 'Not found', body: html`<section class="page-hero center"><div class="wrap"><p class="eyebrow">Error 404</p><h1>Missed rep.</h1><p class="lede mx">That page doesn\u2019t exist. Reset and go again.</p><a class="btn btn-lime" href="/">Back to the floor</a></div></section>`.s });
}

module.exports = { home, classes, membership, coaches, about, contact, login, signup, account, notFound };
