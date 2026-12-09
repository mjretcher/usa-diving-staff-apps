/* ==========================================================================
   USA Diving — Qualification routing
   --------------------------------------------------------------------------
   Projects any qualification pathway, not just "the top N advance".

   WHY THIS EXISTS
     The flow engine could express one rule shape: a stop has one field, the
     top N go up, the top few go straight to the final championship. Real
     proposals do not look like that. A worked example:

       Of the top 24 in East/West/Central prelims, the top 8 go straight to the
       SEMI-FINALS at Junior Nationals. Places 9-24 dive the E/W/C final, and
       the top 8 of those go to the PRELIMS at Junior Nationals.

     Two things there are new. Athletes are routed out of a stop MID-COMPETITION
     rather than at the end of it, and two groups arriving at the same
     championship enter it at DIFFERENT ROUNDS. Neither can be written as a
     single advance count.

   THE MODEL
     A level has rounds. Each round has routes, and a route says: places LO to
     HI finishing this round go to that level, entering at that round. A route
     with no destination is elimination. That single shape expresses the
     current rulebook, the example above, and anything else built from
     placements — which is what a qualification pathway is.

       {from:'prelim', lo:1, hi:8,  to:{level:3, round:'semi'}}
       {from:'prelim', lo:9, hi:24, to:{level:2, round:'final'}}
       {from:'final',  lo:1, hi:8,  to:{level:3, round:'prelim'}}

   WHAT IT DELIBERATELY DOES NOT DO
     It does not decide who wins. Places are counted, never simulated — a band
     of places 9 to 24 yields however many athletes actually sit in that band,
     capped by the size of the field. Nothing here invents a score.
   ========================================================================== */
(function(){
'use strict';

const ROUND_ORDER = ['prelim', 'quarter', 'semi', 'final'];
const ROUND_NAME  = {prelim:'Preliminaries', quarter:'Quarter-finals',
                     semi:'Semi-finals', final:'Finals'};

/* How many athletes sit in places lo..hi of a field this size. A band reaching
   beyond the field simply yields fewer, exactly as a short field sends fewer
   divers on under the current rules. */
function bandCount(fieldSize, lo, hi){
  const a = Math.max(1, Math.floor(lo || 1));
  const b = Math.floor(hi == null ? Infinity : hi);
  if (!(fieldSize > 0) || b < a) return 0;
  return Math.max(0, Math.min(b, fieldSize) - a + 1);
}

/* ---------- proportional qualification ----------
   A route may carry a SHARE: instead of a fixed band of places, a set fraction
   of the field in that event at that meet qualifies (the count fixed from the
   entries, half rounds up). Fields of `smallAll` or fewer (default 3) all
   qualify. `extra` adds the measured uplift from a cross-meet score threshold.
   The route's lo/hi band then applies WITHIN that quota, so "places 1-2 to the
   semifinal, the rest of the share to prelims" is two ordinary routes:
     {from:'final', lo:1, hi:2, share:0.55, to:{level:2, round:'semi'}}
     {from:'final', lo:3,       share:0.55, to:{level:2, round:'prelim'}}
   A route may also FILL a round to a size -- `fillTo:36` sends the top
   finishers until the destination round holds 36 (direct seats included).
   Any of share / extra / smallAll / fillTo may be overridden per event through
   byCell, like lo and hi. Routes without these fields behave exactly as before. */
function pick(rt, ov, k){ return (ov && ov[k] != null) ? ov[k] : rt[k]; }
function quotaOf(size, rt, ov){
  const share = pick(rt, ov, 'share');
  if (share == null || !(size > 0)) return size;
  const small = pick(rt, ov, 'smallAll'); const lim = small == null ? 3 : small;
  if (size <= lim) return size;
  const extra = +pick(rt, ov, 'extra') || 0;
  return Math.min(size, Math.floor(share * size + 0.5) * (1 + extra));
}
/* Places a route creates from a field of `size`, before any fill limit. */
function routeCount(size, rt, cell){
  const ov = cell && rt.byCell && rt.byCell[cell];
  return bandCount(quotaOf(size, rt, ov), ov ? ov.lo : rt.lo, ov ? ov.hi : rt.hi);   // same lo/hi rule as before
}
/* A round's size limit for one event: capByCell[cell], else capPlatform for
   platform cells, else cap. null = unlimited. */
function capOf(round, cell){
  if (!round) return null;
  if (round.capByCell && round.capByCell[cell] != null) return round.capByCell[cell];
  if (cell && cell[2] === 'P' && round.capPlatform != null) return round.capPlatform;
  return round.cap != null ? round.cap : null;
}

/* The rounds a level runs, in competition order. */
function roundsOf(level){
  const r = (level && level.rounds && level.rounds.length) ? level.rounds : [{key:'final'}];
  return r.slice().sort((x,y) => ROUND_ORDER.indexOf(x.key) - ROUND_ORDER.indexOf(y.key));
}

/* ---------- the current rulebook, as routes ----------
   Written out rather than hard-coded in the engine, so the 2026 pathway is one
   configuration among many and can be diffed against a proposal. */
function defaultRouting(levelCount, finalLevel){
  const F = finalLevel == null ? levelCount : finalLevel;
  // Championship not on the map (F past the last painted level, e.g. Regions /
  // Zones / E-W-C with Junior Nationals as the top meet): every painted level
  // is an ordinary stage, so E/W/C keeps its prelim -> final route; routes to F
  // are dropped by the caller because F is off the map.
  const offMap = F > levelCount;
  const stages = offMap ? levelCount + 1 : levelCount;
  const out = [];
  for (let L = 0; L < stages; L++){
    if (L === 0){
      // Regionals and Zones run a single round, so their only round is the
      // final one and that is also where arrivals land.
      out.push({rounds:[{key:'final'}],
                routes:[{from:'final', lo:1, hi:15, to:{level:1, round:'final'}}]});
    } else if (L === 1){
      out.push({rounds:[{key:'final'}],
                routes:[{from:'final', lo:1,  hi:3,  to:{level:F, round:'prelim'}},
                        {from:'final', lo:4,  hi:18, to:{level:2, round:'prelim'}}]});
    } else {
      out.push({rounds:[{key:'prelim'},{key:'final'}],
                routes:[{from:'prelim', lo:1, hi:12, to:{level:L, round:'final'}},
                        {from:'final',  lo:1, hi:3,  to:{level:F, round:'prelim'}}]});
    }
  }
  if (!offMap) out.push({rounds:[{key:'prelim'},{key:'final'}],
            routes:[{from:'prelim', lo:1, hi:12, to:{level:F, round:'final'}}]});
  return out;
}

/* ---------- the CCE 2027 rule proposal, as routes ----------
   The final rule proposal the CCE sent to the Board on 8 Dec 2026 (Articles
   303, 305, 306 and the average-score section), hardcoded as the 2027 default
   (Mike, 2026-12-08). Pending Board approval, so it is labelled as proposed.
   Three levels: Regionals (12) -> Zones (6) -> Junior Nationals.
     Regionals: springboard top 18 US citizens to Zones, all age groups A-D.
                Platform needs no Regional qualification (open entry at Zones).
     Zones:     springboard 1-4 to JN semifinal, 5-12 to JN prelims;
                platform    1-4 to JN semifinal, 5-9  to JN prelims.
     JN:        prelims top 9 to the semifinal, semifinal top 12 to the final.
   Replacement floors, the foreign-diver rules and the average-score bars are
   not place bands, so they are carried as text (CCE2027.rules), not routes. */
function platformCells(){
  const out = [];
  ['A','B','C','D'].forEach(a => ['G','B'].forEach(g => out.push(a + g + 'P')));
  return out;
}
function cce2027Routing(){
  const none = {}, plat9 = {};
  platformCells().forEach(c => { none[c] = {lo: 1, hi: 0}; plat9[c] = {lo: 5, hi: 9}; });
  return [
    {rounds: [{key: 'final'}],
     routes: [{from: 'final', lo: 1, hi: 18, to: {level: 1, round: 'final'}, byCell: none}]},
    {rounds: [{key: 'final'}],
     routes: [{from: 'final', lo: 1, hi: 4,  to: {level: 2, round: 'semi'}},
              {from: 'final', lo: 5, hi: 12, to: {level: 2, round: 'prelim'}, byCell: plat9}]},
    {rounds: [{key: 'prelim'}, {key: 'semi'}, {key: 'final'}],
     routes: [{from: 'prelim', lo: 1, hi: 9,  to: {level: 2, round: 'semi'}},
              {from: 'semi',   lo: 1, hi: 12, to: {level: 2, round: 'final'}}]},
  ];
}
const CCE2027 = {
  id: 'bi:cce2027',
  name: 'CCE 2027 rules (proposed, pending Board approval)',
  status: 'Proposed. Sent by the CCE to the USA Diving Board of Directors, December 2026; not yet approved.',
  levelNames: ['Regionals', 'Zones', 'Junior Nationals'],
  rules: [
    ['Regionals (Art. 306)', [
      'Twelve Regional Championships. They are the qualifying meet for every junior age group (A, B, C and D) in individual springboard.',
      'Top 18 eligible US citizens in each springboard event qualify to their Zone. Foreign divers finishing in the top 18 do not take one of those spots.',
      'A qualifier who declines is replaced by the next eligible US citizen in order of finish until 18 US citizens are identified.',
      'Platform at Zones needs no Regional qualification (membership, age group and eligibility rules still apply).',
      'Hosts are encouraged to add platform, Future Champions and synchro events, with USA Diving approval; they do not change springboard qualification.']],
    ['Zones (Art. 305)', [
      'Six Zone Championships.',
      'Springboard: places 1-4 go straight to the Junior Nationals semifinal (replacements no lower than 8th); places 5-12 go to the preliminaries (replacements no lower than 18th).',
      'Platform: places 1-4 go straight to the semifinal (replacements no lower than 7th); places 5-9 go to the preliminaries (replacements no lower than 12th).',
      'When foreign divers sit in qualifying places, more US citizens are added in order of finish to keep the full number of US citizen spots.']],
    ['Junior Nationals (Art. 303)', [
      'Every individual springboard and platform event runs preliminaries, semifinal and final.',
      'Preliminaries: full required list; top 9 US citizens advance to the semifinal.',
      'Semifinal: Zone direct qualifiers plus the 9 from the preliminaries, full required list; top 12 US citizens go to the final.',
      'Final: optional dives only, added to the limit-dive scores carried from the semifinal.',
      'Split boards may be used in the preliminaries and semifinal. Former 303(p) (meet director builds the schedule) is struck: the schedule is set by the National Office with the CCE and HP.']],
    ['Foreign divers (Art. 102)', [
      'Follows the current rulebook, Article 102: non-US citizens never take a qualifying spot or medal from a US citizen at Region and Zone events.',
      'Foreign divers qualify only through their actual finishing place and are never moved into a spot through another diver withdrawing; replacement spots go only to eligible US citizens.',
      'A non-US citizen competes at Junior Nationals only if the HP Department and the CCE decide so.']],
    ['Qualifying by average score', [
      'Regionals to Zones: the average of the 18th-place score (or last place in a smaller field) in each event across all Regionals.',
      'Zones to the JN semifinal: the average 4th-place score; Zones to the JN preliminaries: the average 12th-place score (springboard).',
      'Any score outside one standard deviation of the average (DiveMeets.com) is dropped and the average recalculated. Divers at or above it may advance.']],
  ],
  notProjected: 'Replacement floors, foreign-diver adjustments and average-score qualifiers are not place bands, so the projection counts the place bands only.',
};

/* ---------- validation ----------
   Overlapping bands double-count athletes and gaps silently drop them. Both
   produce a plausible-looking number, which is the dangerous kind of wrong, so
   they are reported before anyone reads the projection. */
function validate(routing){
  const problems = [];
  routing.forEach((lvl, L) => {
    const rounds = roundsOf(lvl).map(r => r.key);
    const byRound = {};
    (lvl.routes || []).forEach(rt => (byRound[rt.from] = byRound[rt.from] || []).push(rt));

    Object.keys(byRound).forEach(rk => {
      if (rounds.indexOf(rk) < 0){
        problems.push({level:L, kind:'no-such-round',
          msg:`routes leave a "${rk}" round that this level does not run`});
      }
      // A route pointing at a round the destination does not run is the worst
      // kind of error: the athletes simply never arrive, and every downstream
      // number is quietly too small. Checking departures alone missed it.
      byRound[rk].forEach(rt => {
        if (!rt.to) return;
        const dest = routing[rt.to.level];
        if (!dest){
          problems.push({level:L, kind:'no-such-level',
            msg:`a route out of ${rk} points at level ${rt.to.level}, which does not exist`});
          return;
        }
        if (roundsOf(dest).every(r => r.key !== rt.to.round)){
          problems.push({level:L, kind:'no-such-destination-round',
            msg:`places ${rt.lo}-${rt.hi ?? '∞'} out of ${rk} are sent to the "${rt.to.round}" ` +
                `round of level ${rt.to.level}, which only runs ` +
                roundsOf(dest).map(r=>`"${r.key}"`).join(', ')});
        }
      });
      // Routes with per-event overrides (byCell) are checked event by event, on
      // the band each event actually uses; an empty band (hi below lo) sends
      // nobody and cannot overlap. Without overrides, the level bands as before.
      const cellKeys = Array.from(new Set([].concat(...byRound[rk].map(rt => Object.keys(rt.byCell || {})))));
      const variants = cellKeys.length ? cellKeys.map(c => byRound[rk].map(rt => {
          const ov = rt.byCell && rt.byCell[c]; return ov ? Object.assign({}, rt, {lo: ov.lo, hi: ov.hi}) : rt; })
        .filter(rt => !(rt.hi != null && rt.hi < (rt.lo || 1)))) : [byRound[rk]];
      variants.forEach(vr => {
      const bands = vr.slice().sort((a,b) => (a.lo||1) - (b.lo||1));
      for (let i = 1; i < bands.length; i++){
        const prev = bands[i-1], cur = bands[i];
        const prevHi = prev.hi == null ? Infinity : prev.hi;
        if ((cur.lo || 1) <= prevHi){
          problems.push({level:L, kind:'overlap',
            msg:`places ${cur.lo}-${cur.hi ?? '∞'} overlap ${prev.lo}-${prev.hi ?? '∞'} out of ${rk} — ` +
                `athletes in both bands would be counted twice`});
        } else if ((cur.lo || 1) > prevHi + 1){
          problems.push({level:L, kind:'gap',
            msg:`places ${prevHi + 1}-${(cur.lo||1) - 1} out of ${rk} go nowhere — ` +
                `intended, or a gap?`});
        }
      }
      });
    });

    (lvl.routes || []).forEach(rt => {
      if (rt.share != null && !(rt.share > 0 && rt.share <= 1))
        problems.push({level:L, kind:'bad-share', msg:`a route out of ${rt.from} has a share of ${rt.share} — use a fraction between 0 and 1`});
      if (rt.fillTo != null && !(rt.fillTo >= 1))
        problems.push({level:L, kind:'bad-fill', msg:`a route out of ${rt.from} fills to ${rt.fillTo} — use a round size of 1 or more`});
    });
    rounds.forEach(rk => {
      const leaves = (byRound[rk] || []).length;
      const fed = L === 0 && rk === rounds[0];
      const arrives = routing.some(l2 => (l2.routes||[]).some(rt =>
        rt.to && rt.to.level === L && rt.to.round === rk));
      if (!leaves && !arrives && !fed){
        problems.push({level:L, kind:'orphan-round',
          msg:`the "${rk}" round is never entered and never left`});
      } else if (arrives && !leaves && rounds.indexOf(rk) < rounds.length - 1){
        // Elimination is a normal outcome, so a level's LAST round having no
        // exit is expected. An earlier round with athletes in it and no way out,
        // while a later round exists, means the sequence is broken and those
        // athletes are stranded.
        problems.push({level:L, kind:'stranded',
          msg:`athletes reach the "${rk}" round but nothing takes them out of it, ` +
              `while a later round runs here — is the sequence wired through?`});
      } else if (leaves && !arrives && !fed){
        // Adding a round does not rewire what feeds it. The round then sits at
        // zero and every route out of it quietly does nothing -- which reads as
        // a structure that simply produces no athletes rather than as an error.
        problems.push({level:L, kind:'unfed-round',
          msg:`nothing arrives at the "${rk}" round, so the routes out of it move nobody — ` +
              `something upstream probably still points at a later round here`});
      }
    });
  });
  const uniq = new Map(); problems.forEach(p => uniq.set(p.level + '|' + p.msg, p));
  return Array.from(uniq.values());
}

/* ---------- projection ----------
   entries0  : per level-0 group, {cell: count} — the observed starting field
   groupOf   : (fromLevel, fromGroup, toLevel) -> destination group index
   conv      : optional {level: {cell: multiplier}} take-up, applied on arrival
   Returns field sizes for every level, group, round and cell.
*/
function project(opts){
  const routing = opts.routing;
  const entries0 = opts.entries0 || [];
  const groupCount = opts.groupCount;          // (level) -> number of groups
  const groupOf = opts.groupOf;                // (fromL, fromG, toL) -> group index
  const conv = opts.conv || {};
  const cells = opts.cells;

  /* A stage only contests the events it runs. Platform at Regionals is
     exhibition, Groups C and D do not appear there at all in 2026 -- and a
     proposal may switch any of that on or off. Athletes routed into an event a
     stage does not hold simply do not compete it; they are not an error and
     they are not carried forward. */
  const offered = (L, cell) => {
    const no = routing[L] && routing[L].notOffered;
    return !(no && no.indexOf(cell) >= 0);
  };

  // field[L][round][group][cell]
  const field = routing.map((lvl, L) => {
    const f = {};
    roundsOf(lvl).forEach(r => {
      f[r.key] = Array.from({length: Math.max(1, groupCount(L))}, () => ({}));
    });
    return f;
  });

  /* arrivals[L][round][group][cell] -- the people who JOIN this meet at this
     round, as opposed to those already at it who qualified through from an
     earlier round of the same meet.

     This is the distinction an entry fee turns on. An athlete pays once, when
     they enter a meet. Qualifying out of the prelim into the final of the same
     meet is not a second entry and is not charged again. But an athlete seeded
     straight into a later round from somewhere else -- which the published 2026
     rules do, sending Zone places 1-3 directly into the championship prelim
     past the stage below -- IS an entry, and has to be counted, or the meet's
     revenue is short by everyone who skipped a stage. */
  const arrivals = routing.map((lvl, L) => {
    const f = {};
    roundsOf(lvl).forEach(r => {
      f[r.key] = Array.from({length: Math.max(1, groupCount(L))}, () => ({}));
    });
    return f;
  });
  const arrive = (L, r, g, cell, n) => {
    const a = arrivals[L] && arrivals[L][r] && arrivals[L][r][g];
    if (a) a[cell] = (a[cell] || 0) + n;
  };

  // Seed the entry level.
  const firstRound = roundsOf(routing[0])[0].key;
  entries0.forEach((row, g) => {
    if (!field[0][firstRound][g]) return;
    cells.forEach(c => {
      if (row[c] && offered(0, c)){
        field[0][firstRound][g][c] = row[c];
        arrive(0, firstRound, g, c, row[c]);       // the seed is an entry
      }
    });
  });

  /* Athletes who JOIN at a stage without passing through the one below. Half
     the real pathway works this way and none of it is expressible as a place
     band, because those athletes are not at the level below to be banded:
     Groups C and D enter at Zones directly, platform enters at Zones because it
     is non-qualifying at Regionals, YMCA champions enter at E/W/C, the HP Squad
     enters at the championships. Without this the engine cannot reproduce the
     season we actually ran -- it comes out 37% light at Zones.

     Spread across a level's stops in proportion to `share`, so redrawing the map
     moves them the way it moves everyone else. */
  routing.forEach((lvl, L) => {
    const ent = lvl.entering;
    if (!ent) return;
    const rk = roundsOf(lvl)[0].key;
    const n = Math.max(1, groupCount(L));
    const sh = (opts.share && opts.share(L)) || null;
    cells.forEach(c => {
      const total = +ent[c] || 0;
      if (!total || !offered(L, c)) return;
      for (let g = 0; g < n; g++){
        const w = sh ? (sh[g] && sh[g][c] != null ? sh[g][c] : 1/n) : 1/n;
        const add = total * w;
        if (add > 0 && field[L][rk][g]){
          field[L][rk][g][c] = (field[L][rk][g][c] || 0) + add;
          arrive(L, rk, g, c, add);                 // joining at this stage is an entry
        }
      }
    });
  });

  // placed[L][round][group][cell]: places OFFERED into a round before take-up.
  // A capped round fills by roll-down: if at least `cap` places were offered,
  // declines pass down the results and the round still fills to its cap.
  const placed = routing.map((lvl, L2) => { const f = {}; roundsOf(lvl).forEach(r => {
    f[r.key] = Array.from({length: Math.max(1, groupCount(L2))}, () => ({})); }); return f; });
  const capped = [];
  const flows = [], dropped = [];
  // Returns how many actually arrive (after take-up), 0 if the place goes nowhere.
  const add = (toL, toR, toG, cell, n, fromL) => {
    if (n <= 0) return 0;
    if (!offered(toL, cell)) return 0;
    const lvl = field[toL];
    if (!lvl || !lvl[toR] || !lvl[toR][toG]){
      // Record it. Athletes vanishing without trace is how a projection ends up
      // confidently wrong.
      dropped.push({toLevel:toL, toRound:toR, toGroup:toG, cell, n,
                    why: !lvl ? 'no such level' : !lvl[toR] ? 'no such round' : 'no such group'});
      return 0;
    }
    // conv is take-up behaviour on JOINING a level from elsewhere -- the same
    // distinction arrive() draws below. Re-applying it on an internal round
    // transition (prelim -> that level's own final) would convert the same
    // arrived athletes twice for no reason: they already took up their place.
    const k = (fromL !== toL && conv[toL] && conv[toL][cell] != null) ? conv[toL][cell] : 1;
    lvl[toR][toG][cell] = (lvl[toR][toG][cell] || 0) + n * k;
    const pl = placed[toL] && placed[toL][toR] && placed[toL][toR][toG];
    if (pl) pl[cell] = (pl[cell] || 0) + n;
    // Arriving from a DIFFERENT level is joining a new meet, so it is an entry.
    // Moving between rounds of the same level is qualifying, and is not.
    if (fromL !== toL) arrive(toL, toR, toG, cell, n * k);
    return n * k;
  };

  // Levels in order; rounds within a level in competition order. A route may
  // only ever point forward, which is what makes one pass sufficient.
  // Apply a round's size limit once everything arriving from other levels (and
  // from the earlier rounds of this level) is in, and before anyone leaves it.
  const applyCap = (L, r) => {
    for (let g = 0; g < groupCount(L); g++){
      const here = field[L][r.key] && field[L][r.key][g]; if (!here) continue;
      cells.forEach(cell => {
        const cap = capOf(r, cell); if (cap == null) return;
        const cur = here[cell] || 0; if (cur <= 0) return;
        const offeredPlaces = (placed[L][r.key][g] || {})[cell] || 0;
        const next = (r.rollDown !== false && offeredPlaces >= cap) ? cap : Math.min(cur, cap);
        if (Math.abs(next - cur) < 1e-9) return;
        const ratio = next / cur; here[cell] = next;
        const a = arrivals[L][r.key][g]; if (a && a[cell]) a[cell] *= ratio;
        capped.push({level:L, round:r.key, group:g, cell, from:cur, to:next});
      });
    }
  };
  routing.forEach((lvl, L) => {
    roundsOf(lvl).forEach(r => {
      applyCap(L, r);
      const outs = (lvl.routes || []).filter(rt => rt.from === r.key);
      for (let g = 0; g < groupCount(L); g++){
        const here = field[L][r.key][g] || {};
        cells.forEach(cell => {
          const size = here[cell] || 0;
          if (size <= 0) return;
          outs.forEach(rt => {
            // A route's band is per-level by default. rt.byCell[cell] lets one
            // cell override lo/hi without a second model — Group A 1-meter can
            // send 12 while the route's level default sends 15 to everyone else.
            const ov = rt.byCell && rt.byCell[cell];
            let n = routeCount(size, rt, cell);
            if (!n || !rt.to) return;
            const toL = rt.to.level;
            const toG = (toL === L) ? g : groupOf(L, g, toL);
            if (toG == null) return;
            const fill = pick(rt, ov, 'fillTo');
            if (fill != null){
              const dest = field[toL] && field[toL][rt.to.round] && field[toL][rt.to.round][toG];
              n = Math.min(n, Math.max(0, fill - ((dest && dest[cell]) || 0)));
              if (!n) return;
            }
            const arrived = add(toL, rt.to.round, toG, cell, n, L);
            // n = places the band creates; arrived = how many of them take it up.
            flows.push({fromLevel:L, fromRound:r.key, fromGroup:g,
                        toLevel:toL, toRound:rt.to.round, toGroup:toG,
                        cell, n, arrived});
          });
        });
      }
    });
  });

  const problems = validate(routing);
  if (dropped.length){
    const n = dropped.reduce((s,d) => s + d.n, 0);
    problems.push({level:null, kind:'dropped',
      msg:`${Math.round(n)} athlete place(s) were routed somewhere that does not exist and ` +
          `have been lost from the projection — fix the routes before reading these numbers`});
  }
  return {field, arrivals, flows, dropped, problems, capped};
}

/* Total athletes entering a level's given round, across groups and cells. */
/* How many people ENTER a meet -- summed across every round they can join at,
   so someone seeded straight into a later round is counted once, and someone
   qualifying prelim-to-final is not counted twice. This is the number an entry
   fee multiplies, and it is NOT the same as the size of any single round. */
function entriesAt(res, level, group, cells){
  const a = res && res.arrivals && res.arrivals[level];
  if (!a) return 0;
  let t = 0;
  for (const rk in a){
    const g = a[rk][group];
    if (!g) continue;
    (cells || Object.keys(g)).forEach(c => { t += g[c] || 0; });
  }
  return t;
}

/* Per-cell version, for a meet's event list. */
function entriesCellAt(res, level, group, cell){
  const a = res && res.arrivals && res.arrivals[level];
  if (!a) return 0;
  let t = 0;
  for (const rk in a){ const g = a[rk][group]; if (g) t += g[cell] || 0; }
  return t;
}

function sizeAt(res, level, round, cells){
  const lvl = res.field[level];
  if (!lvl || !lvl[round]) return 0;
  return lvl[round].reduce((s, g) =>
    s + cells.reduce((q, c) => q + (g[c] || 0), 0), 0);
}

/* Plain-English description of a level's routes, for a report or a panel. */
function describe(routing, L, levelName){
  const lvl = routing[L];
  if (!lvl) return '';
  return roundsOf(lvl).map(r => {
    const outs = (lvl.routes || []).filter(rt => rt.from === r.key);
    if (!outs.length) return `${ROUND_NAME[r.key] || r.key}: nobody advances`;
    return `${ROUND_NAME[r.key] || r.key}: ` + outs.map(rt => {
      const band = rt.hi == null ? `places ${rt.lo} and below`
                 : rt.lo === rt.hi ? `place ${rt.lo}`
                 : `places ${rt.lo}–${rt.hi}`;
      const pre = (rt.share != null ? `${Math.round(rt.share*100)}% of each event's field` + (rt.lo > 1 || rt.hi != null ? `, ${band}` : '') : band)
                + (rt.fillTo != null ? ` (filling to ${rt.fillTo})` : '');
      if (!rt.to) return `${pre} out`;
      const dest = levelName(rt.to.level);
      const rn = (ROUND_NAME[rt.to.round] || rt.to.round).toLowerCase();
      return `${pre} → ${dest} ${rn}`;
    }).join('; ');
  }).join(' · ');
}

/* The round a level is entered at when nothing says otherwise: its first. */
function entryRound(level){ return roundsOf(level)[0].key; }


/* ==========================================================================
   ENTRIES vs DIVERS
   --------------------------------------------------------------------------
   A field of 40 entries is not 40 people. Athletes commonly contest two or
   three events, so entries answer "how long is the session and what does it
   bill", while divers answer "how many bodies need a hotel, a warm-up lane and
   an award".

   Overlap is bounded and observable: an athlete competes only within their own
   age group and gender, across at most three individual boards. So rather than
   dividing by one global average, this uses the measured share of athletes
   contesting each COMBINATION of boards, per stage, per age group, per gender
   (athlete-multiplicity.json).

   The estimate carries its own quality check. Each board implies an athlete
   count independently -- entries on 1M divided by the share of athletes who
   contest 1M, and so on. If a projection has not disturbed the board mix those
   three agree; if it has, they diverge, and the spread is reported rather than
   averaged away. A wide spread means the historical mix no longer describes
   the field and the headcount should be treated as indicative.
   ========================================================================== */
const BOARDS3 = ['1','3','P'];

/* Share of athletes in a cell who contest a given board, from the measured
   combination mix. */
function boardShare(combos, board){
  let p = 0;
  for (const k in combos) if (k.indexOf(board) >= 0) p += combos[k];
  return p;
}
function meanEvents(combos){
  let m = 0;
  for (const k in combos) m += combos[k] * k.length;
  return m;
}

/* entriesByCell : {AG1: n, AG3: n, AGP: n, ...}
   mult          : athlete-multiplicity.json
   stageKey      : e.g. "Zones|2026" -- which measured behaviour to apply
   Returns divers per age-group+gender block and in total, with a spread. */
function estimateDivers(entriesByCell, mult, stageKey){
  const cells = (mult && mult.cells && mult.cells[stageKey]) || null;
  if (!cells) return {ok:false, reason:'no measured behaviour for ' + stageKey};
  const blocks = {};
  let total = 0, worst = 0;
  Object.keys(cells).forEach(block => {
    const m = cells[block];
    const raw = m.combinations || {};
    const e = {};
    let sum = 0;
    BOARDS3.forEach(b => { e[b] = entriesByCell[block + b] || 0; sum += e[b]; });
    if (sum <= 0) return;

    /* Re-base the historical mix onto the boards this projection actually
       runs. Drop platform and the old mix still expects platform entries, so
       dividing by its average understates the headcount -- and the boards that
       remain agree with each other, so nothing looks wrong. Athletes who
       contested only the dropped boards leave the population entirely. */
    const present = BOARDS3.filter(b => e[b] > 0);
    const combos = {};
    let kept = 0;
    for (const k in raw){
      const nk = k.split('').filter(ch => present.indexOf(ch) >= 0).join('');
      if (!nk) continue;
      combos[nk] = (combos[nk] || 0) + raw[k];
      kept += raw[k];
    }
    if (kept > 0) for (const k in combos) combos[k] /= kept;
    const droppedBoards = BOARDS3.filter(b => e[b] === 0 && boardShare(raw, b) > 0.05);

    // One estimate per board, independently.
    const per = [];
    BOARDS3.forEach(b => {
      const share = boardShare(combos, b);
      if (share > 0.02 && e[b] > 0) per.push({board:b, athletes: e[b] / share});
    });
    const mean = meanEvents(combos) || m.entries_per_athlete || 2;
    const pooled = sum / mean;
    const lo = per.length ? Math.min(...per.map(p => p.athletes)) : pooled;
    const hi = per.length ? Math.max(...per.map(p => p.athletes)) : pooled;
    const spread = pooled > 0 ? (hi - lo) / pooled : 0;
    if (spread > worst) worst = spread;
    blocks[block] = {entries: sum, divers: pooled, lo, hi, spread,
                     mean_events: mean, measured_mean: m.entries_per_athlete,
                     dropped_boards: droppedBoards,
                     population_kept: kept};
    total += pooled;
  });
  const dropped = Object.keys(blocks).some(b => (blocks[b].dropped_boards||[]).length);
  return {ok:true, blocks, divers: total, spread: worst, basis: stageKey,
          boards_dropped: dropped,
          // Above roughly a fifth, the boards disagree enough that the mix has
          // moved and this is an indication rather than a count.
          // Above roughly a fifth the boards disagree enough that the mix has
          // moved. A dropped board is a mix change too, even when the boards
          // that remain agree perfectly with each other.
          reliable: worst <= 0.20 && !dropped};
}

/* Divers at one level and round of a projection. */
function diversAt(res, level, round, cells, mult, stageKey){
  const lvl = res.field[level];
  if (!lvl || !lvl[round]) return {ok:false, reason:'no such round'};
  const byCell = {};
  lvl[round].forEach(g => cells.forEach(c => { byCell[c] = (byCell[c] || 0) + (g[c] || 0); }));
  return estimateDivers(byCell, mult, stageKey);
}


/* ==========================================================================
   WHAT GETS BILLED
   --------------------------------------------------------------------------
   Summing every round would charge an athlete three times for one meet. A
   diver who swims prelims, semis and finals at the championships entered once
   and paid once; the rounds are the competition, not separate entries.

   So a billable entry is an arrival from ANOTHER level -- turning up at a new
   meet -- while movement between rounds inside a level bills nothing. The
   entry level is billed on its starting field.
   ========================================================================== */
function billableEntries(res, level, cells, seedRows){
  const out = {};
  if (level === 0){
    (seedRows || []).forEach(row => cells.forEach(c => {
      if (row[c]) out[c] = (out[c] || 0) + row[c];
    }));
    return out;
  }
  (res.flows || []).forEach(f => {
    if (f.toLevel !== level || f.fromLevel === level) return;
    out[f.cell] = (out[f.cell] || 0) + f.n;
  });
  return out;
}

/* Billable entries per group, in the shape the fee model already consumes. */
function billableByGroup(res, level, cells, seedRows, groupCount){
  const rows = Array.from({length: Math.max(1, groupCount(level))}, () => ({}));
  if (level === 0){
    (seedRows || []).forEach((row, g) => {
      if (!rows[g]) return;
      cells.forEach(c => { if (row[c]) rows[g][c] = (rows[g][c] || 0) + row[c]; });
    });
    return rows;
  }
  (res.flows || []).forEach(f => {
    if (f.toLevel !== level || f.fromLevel === level) return;
    if (!rows[f.toGroup]) return;
    rows[f.toGroup][f.cell] = (rows[f.toGroup][f.cell] || 0) + f.n;
  });
  return rows;
}

/* Fee income for a pathway. fees[level] = {qual, non}; isQual(level, cell)
   decides which applies; levy is the per-entry pass-through. */
function revenue(res, cells, seedRows, opts){
  const fees = opts.fees || [];
  const isQual = opts.isQual || (() => true);
  const levy = opts.levy || 0;
  const per = [], n = res.field.length;
  let gross = 0, entries = 0;
  for (let L = 0; L < n; L++){
    const b = billableEntries(res, L, cells, seedRows);
    const f = fees[L] || {qual:0, non:0};
    let q = 0, nq = 0, rev = 0;
    cells.forEach(c => {
      const e = b[c] || 0;
      if (!e) return;
      if (isQual(L, c)){ q += e; rev += e * (f.qual || 0); }
      else { nq += e; rev += e * (f.non || 0); }
    });
    const ent = q + nq;
    const lv = ent * levy;
    per.push({level:L, entries:ent, qual:q, nonqual:nq, gross:rev, levy:lv, net:rev - lv});
    gross += rev; entries += ent;
  }
  const levyTotal = entries * levy;
  return {perLevel: per, entries, gross, levy: levyTotal, net: gross - levyTotal};
}


/* ==========================================================================
   CAPACITY
   --------------------------------------------------------------------------
   How many places a structure creates, before any athlete exists. Purely the
   arithmetic of the bands: a round that takes places 9 to 24 from three stops
   has 48 places in it per event, whether or not 48 people turn up.

   This is the number that says whether a structure is over-built. A final with
   48 places and a realistic field of 12 is not selective, it is a formality --
   and that is invisible while only projected attendance is shown.
   ========================================================================== */
function capacityAt(routing, L, round, groupCount, cell){
  let cap = 0, unbounded = false;
  routing.forEach((lvl, from) => {
    (lvl.routes || []).forEach(rt => {
      if (!rt.to || rt.to.level !== L || rt.to.round !== round) return;
      const no = routing[L] && routing[L].notOffered;
      if (cell && no && no.indexOf(cell) >= 0) return;
      const ov = cell && rt.byCell && rt.byCell[cell];
      const lo = ov ? ov.lo : rt.lo, hi = ov ? ov.hi : rt.hi;
      let width = (hi == null) ? Infinity : Math.max(0, hi - (lo || 1) + 1);
      const fill = pick(rt, ov, 'fillTo'); if (fill != null) width = Math.min(width, fill);
      if (pick(rt, ov, 'share') != null && !isFinite(width)){ unbounded = true; return; }
      if (!isFinite(width)) { unbounded = true; return; }
      cap += width * Math.max(1, groupCount(from));
    });
  });
  return unbounded ? Infinity : cap;
}

/* Total places across every cell at a level and round. */
function capacityTotal(routing, L, round, groupCount, cells){
  return cells.reduce((s, c) => s + capacityAt(routing, L, round, groupCount, c), 0);
}

window.QualRouting = {
  ROUND_ORDER, ROUND_NAME, roundsOf, bandCount, entryRound, routeCount, quotaOf, capOf,
  defaultRouting, cce2027Routing, CCE2027, validate, project, sizeAt, entriesAt, entriesCellAt, describe,
  estimateDivers, diversAt, boardShare, meanEvents,
  billableEntries, billableByGroup, revenue,
  capacityAt, capacityTotal,
  ALL_CELLS: null,
};

})();
