function compactArchive(readRows, excluded = []) {
  return async (visit, {includeExcluded = false, ids} = {}) => {
    const selected = ids ? new Set(ids) : null;
    const hunts = new Map();
    for (const row of readRows()) {
      if (selected && !selected.has(row.hunt)) continue;
      if (!includeExcluded && excluded.includes(row.hunt)) continue;
      if (!hunts.has(row.hunt)) hunts.set(row.hunt, []);
      hunts.get(row.hunt).push(row);
    }
    for (const [id, rows] of hunts) {
      visit(rows, {id, revision: JSON.stringify(rows), excluded: excluded.includes(id)});
    }
  };
}

module.exports = {compactArchive};
