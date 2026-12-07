const cooldownPreference = 'tracked-spell-cooldowns';
const cooldownIcons = new Map();

// Serialized into the existing scene poll. Read the same button and texture frame as the spell bar.
function readSpellCooldowns(scene, selected, cachedIcons) {
  try {
    const ui = scene.scene?.get('UIScene');
    if (!ui?._spellBtnMeta?.length || !scene.player.knownSpells?.has) return null;
    const rows = [];
    for (const {entry, btn} of ui._spellBtnMeta) {
      const id = entry?.slot === 'fury' ? scene.getCurrentSpellForSlot?.('fury') : entry?.id;
      if (!id || !btn || !(entry.alwaysKnown || scene.player.knownSpells.has(id))) continue;
      const duration = btn._spellData?.cooldownMs;
      if (!(duration > 0)) continue;
      const remaining = btn.cooldownRemaining?.();
      const row = {id, name: btn._spellData.name || id, duration,
        remaining: Number.isFinite(remaining) ? remaining : null};
      if (selected.includes(id) && btn._hasIcon) {
        const key = btn._icon?.texture?.key, frame = btn._icon?.frame?.name;
        if (key && frame != null) {
          row.iconKey = JSON.stringify([key, frame]);
          if (!cachedIcons.includes(row.iconKey)) {
            try { row.image = ui.textures.getBase64(key, frame); } catch {}
          }
        }
      }
      rows.push(row);
    }
    return rows;
  } catch { return null; }
}

function cooldownPollExpression() {
  const selection = JSON.stringify(timerSkillIds(cooldownPreference));
  return '(' + readSpellCooldowns.toString() + ')(s,' + selection + ',' +
    JSON.stringify([...cooldownIcons.keys()]) + ')';
}

function renderCooldowns(reading, now) {
  const rail = document.getElementById('cooldownReadings');
  const picker = document.getElementById('cooldownChoices');
  const selected = timerSkillIds(cooldownPreference);
  const skills = new Map((reading?.cooldowns || []).map(row => [row.id, row]));
  const nameFor = id => skills.get(id)?.name || timerSkillName(id);
  const ids = [...new Set([...skills.keys(), ...selected])].sort((a,b) => nameFor(a).localeCompare(nameFor(b)));
  const signature = JSON.stringify(ids.map(id => [id, nameFor(id), selected.includes(id)]));
  if (picker.dataset.state !== signature) {
    picker.dataset.state = signature;
    picker.replaceChildren();
    if (!ids.length) picker.textContent = 'Connect the meter to see learned spells with cooldowns.';
    for (const id of ids) {
      const choice = document.createElement('label'), input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = selected.includes(id);
      input.onchange = () => {
        const tracked = new Set(timerSkillIds(cooldownPreference));
        if (input.checked) tracked.add(id); else tracked.delete(id);
        localStorage.setItem(cooldownPreference, JSON.stringify([...tracked]));
        // Preserve focus when toggling several spells in the open dialog.
        picker.dataset.state = JSON.stringify(ids.map(key => [key, nameFor(key), tracked.has(key)]));
        renderTimers();
      };
      choice.append(input, nameFor(id));
      picker.append(choice);
    }
  }
  if (!selected.length && rail.firstElementChild?.tagName === "BUTTON") return;
  const cards = selected.map(id => {
    const row = skills.get(id);
    if (row?.image?.startsWith('data:image/png;base64,')) cooldownIcons.set(row.iconKey, row.image);
    const remaining = row?.remaining == null ? null : Math.max(0, row.remaining - Math.max(0, now - reading.at));
    const card = document.createElement('div');
    card.className = 'cooldownCard';
    const image = cooldownIcons.get(row?.iconKey);
    if (image) {
      const icon = document.createElement('img');
      icon.src = image;
      icon.alt = '';
      card.append(icon);
    }
    const name = document.createElement('strong'), status = document.createElement('span');
    name.textContent = nameFor(id);
    status.textContent = remaining == null ? 'No reading' : remaining === 0 ? 'Ready' :
      remaining < 60000 ? Math.ceil(remaining / 1000) + 's' : crafterCountdown(remaining);
    card.dataset.ready = String(remaining === 0);
    card.append(name, status);
    if (remaining != null) {
      const bar = document.createElement('progress');
      bar.max = row.duration;
      bar.value = Math.max(0, row.duration - remaining);
      bar.setAttribute('aria-label', name.textContent + ' cooldown recovery');
      card.append(bar);
    }
    return card;
  });
  rail.replaceChildren(...cards);
  if (!cards.length) {
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.textContent = 'Choose skills';
    choose.onclick = () => document.querySelector('#cooldownPanel .dashboardConfigure').click();
    rail.append(choose);
  }
}
