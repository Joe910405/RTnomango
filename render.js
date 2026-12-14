const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const ITEM_ICON = { NEW: '🧑‍🦽', MASKED: '🎭', SCANNED: '🩻', PLANNED: '📋', WATER: '🥤' };

function drawGame(g) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < MAP_LAYOUT.length; y++) {
    for (let x = 0; x < MAP_LAYOUT[y].length; x++) {
      const ch = MAP_LAYOUT[y][x], px = x * TILE, py = y * TILE;
      ctx.fillStyle = ch === '#' ? '#1e293b' : (x > 10 && y > 3 ? '#1e1b4b' : '#334155');
      ctx.fillRect(px, py, TILE - 1, TILE - 1);

      if (ch === 'D') {
        const alarm = g.doorAlarmTimer > 0 && Math.floor(g.doorAlarmTimer / 5) % 2 === 0;
        ctx.fillStyle = alarm ? '#ef4444' : (g.doorOpen ? '#10b981' : '#f59e0b');
        ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(g.doorOpen ? '門開' : '門關', px + 10, py + 30);
      } else if (STATIONS[ch]) {
        ctx.font = '24px sans-serif';
        ctx.fillText(STATIONS[ch].icon, px + 11, py + 34);
        const slot = g.stationsProgress[`${x},${y}`];
        if (slot) {
          ctx.fillStyle = slot.state === STATIONS[ch].to ? '#4ade80' : '#fbbf24';
          ctx.fillRect(px + 5, py + 4, (TILE - 10) * Math.min(1, slot.prog / STATIONS[ch].time), 6);
        }
      }
    }
  }

  if (g.linac.patient) {
    ctx.font = '24px sans-serif';
    ctx.fillText('🛌', 13 * TILE + 10, 5 * TILE + 34);
    if (g.linac.event) {
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(g.linac.event.text, 11 * TILE, 4 * TILE + 20);
    } else if (g.linac.progress > 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(11 * TILE, 4 * TILE, 4 * TILE, 3 * TILE);
    }
  }

  Object.values(g.players).forEach(p => {
    const role = ROLES[p.id] || ROLES[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = role.color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(role.name.split(' ')[1], p.x - 10, p.y + 4);
    if (p.item) {
      ctx.font = '20px sans-serif';
      ctx.fillText(ITEM_ICON[p.item] || '📦', p.x - 10, p.y - 18);
    }
  });

  if (g.doorAlarmTimer > 0) {
    ctx.fillStyle = 'rgba(220, 38, 38, 0.9)';
    ctx.fillRect(180, 190, 440, 60);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(g.alarmMsg, 220, 228);
  }
}
