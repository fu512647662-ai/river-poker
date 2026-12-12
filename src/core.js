/* RIVER teaching model: terminal river decisions, no rake, no future action. */
(function (root) {
  'use strict';
  const round = (n, d = 1) => Number(n.toFixed(d));
  const pct = n => `${round(n * 100)}%`;
  const bb = n => `${n > 0 ? '+' : ''}${round(n, 2)} bb`;
  function analyse(q) {
    if (!(q.pot > 0) || !(q.bet > 0) || q.bet > 80) throw new Error('Invalid pot or bet');
    const threshold = q.bet / (q.pot + 2 * q.bet);
    if (q.kind === 'odds') return {threshold, best: ['price'], answer: pct(threshold)};
    if (q.kind === 'catch') {
      if (q.value < 0 || q.bluffs < 0 || q.value + q.bluffs === 0) throw new Error('Invalid range');
      const equity = q.bluffs / (q.value + q.bluffs);
      const ev = equity * (q.pot + 2 * q.bet) - q.bet;
      return {threshold, equity, ev, best: Math.abs(ev) < 1e-8 ? ['call', 'fold'] : [ev > 0 ? 'call' : 'fold']};
    }
    if (q.kind === 'bluff') {
      if (q.folds < 0 || q.folds > 1) throw new Error('Invalid fold frequency');
      const ev = q.folds * q.pot - (1 - q.folds) * q.bet;
      return {threshold: q.bet / (q.pot + q.bet), ev, best: Math.abs(ev) < 1e-8 ? ['bet', 'check'] : [ev > 0 ? 'bet' : 'check']};
    }
    throw new Error('Unknown question kind');
  }
  function choices(q) {
    if (q.kind === 'odds') {
      const values = [
        {id: 'price', value: q.bet / (q.pot + 2 * q.bet)},
        {id: 'before-call', value: q.bet / (q.pot + q.bet)},
        {id: 'half-price', value: q.bet / (2 * (q.pot + 2 * q.bet))},
        {id: 'pot-ratio', value: q.bet / q.pot}
      ];
      return values.sort((a, b) => a.value - b.value).map(v => ({id: v.id, label: pct(v.value), sub: '最低所需胜率'}));
    }
    if (q.kind === 'catch') return [{id: 'fold', label: '弃牌', sub: 'Fold · 不再投入'}, {id: 'call', label: '跟注', sub: `Call · ${q.bet} bb`}];
    return [{id: 'check', label: '过牌', sub: 'Check · 直接摊牌'}, {id: 'bet', label: '下注', sub: `Bet · ${q.bet} bb`}];
  }
  function grade(q, answer) {
    const a = analyse(q);
    const correct = a.best.includes(answer);
    let evLoss = null;
    if (q.kind !== 'odds') {
      const chosenEV = ['call', 'bet'].includes(answer) ? a.ev : 0;
      evLoss = Math.max(0, a.ev) - chosenEV;
    }
    return {correct, evLoss: evLoss === null ? null : round(evLoss, 4), ...a};
  }
  function variant(q) {
    return {...q, ...q.change.values, id: `${q.id}-v`, isVariant: true, baseId: q.id};
  }
  function queue(review, event) {
    const next = {...review};
    const id = event.baseId || event.id;
    const old = next[id] || {streak: 0, due: 0, mistakes: 0};
    if (!event.correct) next[id] = {streak: 0, due: event.at + 86400000, mistakes: old.mistakes + 1};
    else if (event.isReview && !event.isVariant && next[id]) {
      const streak = old.streak + 1;
      if (streak >= 2) delete next[id];
      else next[id] = {...old, streak, due: event.at + 3 * 86400000};
    }
    return next;
  }
  const api = {round, pct, bb, analyse, choices, grade, variant, queue};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RiverCore = api;
})(typeof window === 'undefined' ? globalThis : window);
