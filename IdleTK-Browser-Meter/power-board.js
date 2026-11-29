// The same all-class, all-season lifetime XP board shown by the game.
const PowerBoard = (() => {
  const dayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const dayOf = time => dayFormat.format(time);
  const limit = 100;

  // Executed inside the game's scene closure. Return only the fields the tracker uses.
  async function clientPage(client, scene, offset) {
    const game = scene();
    if (game?.player?.name?.toLowerCase() !== 'sonia') throw Error('Connect the meter to Sonia’s game.');
    const character = game._boundCharId, player = game.player;
    const ladder = game.player.veteran === true ? 'veteran' : 'normal';
    const page = await client.fetchLeaderboard({board:'alltime', ladder, offset, own:offset === 0});
    if (!page?.ok) throw Error('IdleTK could not load the Power Board. Try again when the game is online.');
    if (scene()?.player !== player || scene()?._boundCharId !== character ||
        (game.player.veteran === true) !== (ladder === 'veteran')) throw Error('The active character changed during the scan.');
    return {ladder, total:page.total, offset:page.offset, more:page.hasMore, ownRank:page.ownRank,
      rows:page.rows.map(r => ({name:r.name, rank:r.rank, score:r.score, role:r.base_class || '',
        self:r.is_self === true, id:r.entry_id ?? r.character_id ?? r.char_id ?? null}))};
  }
  function readerBinding(source) {
    const sites = [...source.matchAll(/([A-Za-z_$][\w$]*)\.fetchLeaderboard\(\{board:this\._serverBoard\(\)/g)];
    if (sites.length !== 1) return '';
    return 'tracker.powerBoardPage=offset=>(' + clientPage.toString() + ')(' + sites[0][1] + ',tracker.scene,offset);';
  }

  async function capture(readPage, clock = Date.now) {
    const started = clock(), rows = [];
    let first;
    for (;;) {
      const offset = rows.length, page = await readPage(offset);
      if (!first) first = page;
      if (!page || !['normal','veteran'].includes(page.ladder) || page.ladder !== first.ladder ||
          page.offset !== offset || !Array.isArray(page.rows) || typeof page.more !== 'boolean' ||
          page.total !== first.total || (page.total !== null && (!Number.isInteger(page.total) || page.total < 0))) {
        throw Error('The board changed while loading. Retry to save a complete reading.');
      }
      for (const row of page.rows.slice(0, limit - offset)) {
        const rank = Number(row.rank), score = Number(row.score);
        if (rank !== rows.length + 1 || typeof row.name !== 'string' || !row.name.trim() ||
            !['number','string'].includes(typeof row.score) || !String(row.score).trim() || !Number.isFinite(score) || score < 0) {
          throw Error('IdleTK returned an incomplete or out-of-order ranking.');
        }
        rows.push({rank, name:row.name.trim(), score, role:String(row.role || '').trim(), self:row.self === true,
          id:row.id == null ? null : String(row.id)});
      }
      if (!page.more || rows.length === limit) break;
      if (rows.length === offset) throw Error('IdleTK did not return the next page.');
    }
    if (!rows.length || (first.total !== null && rows.length !== Math.min(limit, first.total))) {
      throw Error('IdleTK returned an incomplete board. The previous reading is still available.');
    }
    const self = rows.filter(r => r.self);
    const ownRank = Number(first.ownRank) || self[0]?.rank || null;
    if (self.length > 1 || self.some(r => r.rank !== ownRank || r.name.toLowerCase() !== 'sonia') ||
        (ownRank && (!Number.isInteger(ownRank) || ownRank < 1 || ownRank > (first.total ?? Infinity)))) {
      throw Error('Sonia’s rank changed during the scan. Retry to capture the new standings.');
    }
    if (ownRank && rows[ownRank - 1]) {
      const own = rows[ownRank - 1];
      if (own.name.toLowerCase() !== 'sonia') throw Error('The game’s YOU rank and character row disagree.');
      own.self = true;
    }
    let ownRow = self[0] || rows.find(r => r.self) || null;
    // IdleTK's YOU button can jump to ranks through 1000 even after Sonia leaves the top 100.
    if (ownRank > limit && ownRank <= 1000) {
      const extra = await readPage(ownRank - 1), row = extra?.rows?.[0];
      if (extra?.offset !== ownRank-1 || extra.ladder !== first.ladder || !row?.self ||
          row.name?.toLowerCase() !== 'sonia' || Number(row.rank) !== ownRank ||
          !['number','string'].includes(typeof row.score) || !String(row.score).trim() ||
          !Number.isFinite(Number(row.score)) || Number(row.score) < 0) {
        throw Error('Sonia’s YOU row moved. Refresh to capture the new standings.');
      }
      ownRow = {...row, score:Number(row.score), rank:ownRank};
    }
    const at = clock();
    if (dayOf(started) !== dayOf(at)) throw Error('The date changed during the scan. Refresh to capture the new day.');
    return {day:dayOf(at), at, ladder:first.ladder, ownRank, ownRow, total:first.total, rows};
  }

  function identity(row) {
    if (row.self) return 'self';
    return row.id ? JSON.stringify(['id',row.id]) :
      JSON.stringify(['name',row.name.toLowerCase(),row.role.toLowerCase()]);
  }
  function byIdentity(rows) {
    const index = new Map();
    for (const row of rows) {
      const key = identity(row);
      index.set(key, index.has(key) ? null : row);
    }
    return index;
  }
  function compare(current, earlier) {
    if (earlier && (earlier.ladder !== current.ladder || earlier.at >= current.at)) earlier = null;
    const before = byIdentity(earlier?.rows || []), now = byIdentity(current.rows);
    const days = earlier ? (current.at - earlier.at) / 86400000 : null;
    const own = current.ownRow || now.get('self'), oldOwn = earlier?.ownRow || before.get('self');
    const rows = current.rows.map(row => {
      const key = identity(row), old = row.self ? oldOwn : now.get(key) && before.get(key);
      const ambiguous = now.get(key) === null || before.get(key) === null;
      const change = old ? row.score - old.score : null;
      const climb = old ? old.rank - row.rank : null;
      const gap = own ? own.score - row.score : null;
      const gained = own && oldOwn && old ? (own.score - oldOwn.score) - change : null;
      return {...row, climb, change, gap, gained, pace:old ? change / days : null, places:old ? climb / days : null,
        status:ambiguous ? 'Ambiguous identity' : earlier && !before.has(key) ? 'Entered top 100' : ''};
    });
    const left = earlier?.rows.filter(row => !now.has(identity(row))) || [];
    return {rows, left, days, own:own && {...own, change:oldOwn ? own.score-oldOwn.score : null}};
  }
  return {capture, compare, dayOf, readerBinding};
})();
