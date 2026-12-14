const Game = {
  players: {}, inputs: {}, doorOpen: true, doorAlarmTimer: 0, alarmMsg: '',
  linac: { patient: null, progress: 0, event: null }, stationsProgress: {},
  score: 0, timeLeft: 180,

  start(myId) {
    this.players[myId] = { id: myId, x: 150 + myId * 45, y: 150, item: null, dashCd: 0 };
    this.bindControls();
    if (Net.isHost) setInterval(() => { if (this.timeLeft > 0) this.timeLeft--; }, 1000);
    requestAnimationFrame(() => this.loop());
  },

  bindControls() {
    const inp = { up: false, down: false, left: false, right: false, act: false, dash: false };
    const sync = () => Net.sendInput({ ...inp });

    const bindBtn = (el, k, auto) => {
      const on = (e) => { e.preventDefault(); inp[k] = true; sync(); if (auto) setTimeout(() => { inp[k] = false; sync(); }, 150); };
      const off = (e) => { e.preventDefault(); inp[k] = false; sync(); };
      ['touchstart', 'mousedown'].forEach(ev => el.addEventListener(ev, on));
      if (!auto) ['touchend', 'mouseup', 'mouseleave'].forEach(ev => el.addEventListener(ev, off));
    };
    document.querySelectorAll('.btn-dir').forEach(b => bindBtn(b, b.dataset.key));
    bindBtn(document.getElementById('btn-act'), 'act');
    bindBtn(document.getElementById('btn-dash'), 'dash', true);

    const keys = { ArrowUp:'up', KeyW:'up', ArrowDown:'down', KeyS:'down', ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right', Space:'act', KeyE:'act', ShiftLeft:'dash', ShiftRight:'dash' };
    window.addEventListener('keydown', e => { const k = keys[e.code]; if (k && !inp[k]) { e.preventDefault(); inp[k] = true; sync(); if (k === 'dash') setTimeout(() => { inp.dash = false; sync(); }, 150); } });
    window.addEventListener('keyup', e => { const k = keys[e.code]; if (k && k !== 'dash') { inp[k] = false; sync(); } });
  },

  updateHost() {
    Net.conns.forEach(c => { if (!this.players[c.pid]) this.players[c.pid] = { id: c.pid, x: 150 + c.pid * 45, y: 150, item: null, dashCd: 0 }; });
    if (this.doorAlarmTimer > 0) this.doorAlarmTimer--;

    Object.values(this.players).forEach(p => {
      const i = this.inputs[p.id] || {};
      if (p.dashCd > 0) p.dashCd--;
      const spd = (i.dash && !p.dashCd) ? (p.dashCd = 45, 14) : 3.5;
      const nx = p.x + ((i.right ? 1 : 0) - (i.left ? 1 : 0)) * spd;
      const ny = p.y + ((i.down ? 1 : 0) - (i.up ? 1 : 0)) * spd;

      if (!this.isWall(nx, p.y)) p.x = nx;
      if (!this.isWall(p.x, ny)) p.y = ny;

      Object.values(this.players).forEach(o => {
        if (o.id !== p.id && Math.hypot(p.x - o.x, p.y - o.y) < 30) { o.x += (o.x - p.x) * 0.25; o.y += (o.y - p.y) * 0.25; }
      });
      if (i.act) this.interact(p);
    });

    document.getElementById('orders').innerText = this.linac.patient
      ? `治療室病患: ${this.linac.event ? this.linac.event.text : `劑量進度 ${Math.floor(this.linac.progress)}%`}`
      : '等待病患送入加速器...';
    document.getElementById('score').innerText = `治療數: ${this.score} | ⏱️ ${this.timeLeft}s`;

    Net.broadcastState({ players: this.players, doorOpen: this.doorOpen, doorAlarmTimer: this.doorAlarmTimer, alarmMsg: this.alarmMsg, linac: this.linac, stationsProgress: this.stationsProgress, score: this.score, timeLeft: this.timeLeft });
  },

  isWall(x, y) {
    const ch = MAP_LAYOUT[Math.floor(y / TILE)]?.[Math.floor(x / TILE)];
    return !ch || (ch === 'D' ? !this.doorOpen : ch !== '.');
  },

  interact(p) {
    for (let [dx, dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) {
      const gx = Math.floor((p.x + dx * 38) / TILE), gy = Math.floor((p.y + dy * 38) / TILE);
      const ch = MAP_LAYOUT[gy]?.[gx], st = STATIONS[ch], key = `${gx},${gy}`;
      if (!st) continue;

      if (ch === 'B' && !p.item) return p.item = 'NEW';
      if (ch === 'W' && !p.item) return p.item = 'WATER';
      if (ch === 'D') return !p.dashCd && (this.doorOpen = !this.doorOpen, p.dashCd = 20);

      if (['M', 'C', 'P'].includes(ch)) {
        let slot = this.stationsProgress[key];
        if (!slot && p.item === st.from) { this.stationsProgress[key] = { state: st.from, prog: 0 }; p.item = null; }
        else if (slot?.state === st.from && (slot.prog += 1.8) >= st.time) slot.state = st.to;
        else if (slot?.state === st.to && !p.item) { p.item = slot.state; delete this.stationsProgress[key]; }
        return;
      }

      if (ch === 'L') {
        if (!this.linac.patient && p.item === 'PLANNED') {
          this.linac = { patient: 'READY', progress: 0, event: Math.random() < 0.5 ? FUNNY_EVENTS[Math.floor(Math.random() * FUNNY_EVENTS.length)] : null };
          p.item = null;
        } else if (this.linac.event?.fixItem === p.item) { p.item = null; this.linac.event = null; }
        else if (this.linac.event?.fixHold && (this.linac.progress += 2) >= 40) { this.linac.event = null; this.linac.progress = 0; }
        return;
      }

      if (ch === 'K' && this.linac.patient && !this.linac.event) {
        const inside = Object.values(this.players).some(pl => pl.x > 10 * TILE && pl.y > 3 * TILE);
        if (this.doorOpen || inside) {
          this.doorAlarmTimer = 45;
          this.alarmMsg = this.doorOpen ? '⚠️ 鉛門未關！無法出束！' : '☢️ 治療室內有人！禁止出束！';
          return;
        }
        if ((this.linac.progress += 2.2) >= 100) { this.score++; this.linac = { patient: null, progress: 0, event: null }; this.doorOpen = true; }
        return;
      }
    }
  },

  applyState(s) {
    Object.assign(this, s);
    document.getElementById('score').innerText = `治療數: ${this.score} | ⏱️ ${this.timeLeft}s`;
  },

  loop() {
    if (Net.isHost) this.updateHost();
    drawGame(this);
    requestAnimationFrame(() => this.loop());
  }
};

document.getElementById('btn-host').onclick = () => {
  if (typeof Peer === 'undefined') return alert('找不到 peerjs.min.js，請確認檔案是否在同一資料夾！');
  document.getElementById('lobby-msg').innerText = '正在建立治療室連線中...';
  Net.initHost(id => Game.start(id));
};

document.getElementById('btn-join').onclick = () => {
  if (typeof Peer === 'undefined') return alert('找不到 peerjs.min.js，請確認檔案是否在同一資料夾！');
  const code = document.getElementById('room-input').value.trim();
  if (/^\d{4}$/.test(code)) { document.getElementById('lobby-msg').innerText = `加入 ${code} 號治療室...`; Net.initClient(code, id => Game.start(id)); }
  else alert('請輸入 4 位數字房號！');
};
