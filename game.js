const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

const Game = {
  players: {},
  inputs: {},
  doorOpen: true,
  doorAlarmTimer: 0, // 紅色門警示計時器
  alarmMsg: '',
  linac: { patient: null, progress: 0, event: null },
  stationsProgress: {}, // 記錄 M, C, P 站點上的病患與進度
  score: 0,
  timeLeft: 180,

  start(myId) {
    this.spawnPlayer(myId);
    this.bindControls();
    if (Net.isHost) {
      setInterval(() => { if (this.timeLeft > 0) this.timeLeft--; }, 1000);
    }
    requestAnimationFrame(() => this.loop());
  },

  spawnPlayer(id) {
    this.players[id] = { id, x: 150 + id * 45, y: 150, item: null, dashCd: 0 };
  },

  bindControls() {
    const localInput = { up: false, down: false, left: false, right: false, act: false, dash: false };
    const sync = () => Net.sendInput({ ...localInput });

    document.querySelectorAll('.btn-dir').forEach(btn => {
      const k = btn.dataset.key;
      btn.addEventListener('touchstart', (e) => { e.preventDefault(); localInput[k] = true; sync(); });
      btn.addEventListener('touchend', (e) => { e.preventDefault(); localInput[k] = false; sync(); });
    });

    const actBtn = document.getElementById('btn-act');
    actBtn.addEventListener('touchstart', (e) => { e.preventDefault(); localInput.act = true; sync(); });
    actBtn.addEventListener('touchend', (e) => { e.preventDefault(); localInput.act = false; sync(); });

    const dashBtn = document.getElementById('btn-dash');
    dashBtn.addEventListener('touchstart', (e) => {
      e.preventDefault(); localInput.dash = true; sync();
      setTimeout(() => { localInput.dash = false; sync(); }, 150);
    });
  },

  updateHost() {
    // 確保連線玩家都已生成
    Net.conns.forEach(c => { if (!this.players[c.pid]) this.spawnPlayer(c.pid); });
    if (this.doorAlarmTimer > 0) this.doorAlarmTimer--;

    Object.values(this.players).forEach(p => {
      const inp = this.inputs[p.id] || {};
      if (p.dashCd > 0) p.dashCd--;

      // 移動與衝刺撞人
      let spd = 3.5;
      if (inp.dash && p.dashCd === 0) { spd = 14; p.dashCd = 45; }
      let nx = p.x + ((inp.right ? 1 : 0) - (inp.left ? 1 : 0)) * spd;
      let ny = p.y + ((inp.down ? 1 : 0) - (inp.up ? 1 : 0)) * spd;

      if (!this.isWall(nx, p.y)) p.x = nx;
      if (!this.isWall(p.x, ny)) p.y = ny;

      // 玩家互撞彈開 (增加混亂感)
      Object.values(this.players).forEach(other => {
        if (other.id !== p.id && Math.hypot(p.x - other.x, p.y - other.y) < 30) {
          other.x += (other.x - p.x) * 0.25;
          other.y += (other.y - p.y) * 0.25;
        }
      });

      // 互動處理
      if (inp.act) this.handleInteract(p);
    });

    // 計算待治療狀態提示
    let statusTxt = this.linac.patient
      ? `治療室病患: ${this.linac.event ? this.linac.event.text : `劑量進度 ${Math.floor(this.linac.progress)}%`}`
      : '等待病患送入加速器...';
    document.getElementById('orders').innerText = statusTxt;
    document.getElementById('score').innerText = `治療數: ${this.score} | ⏱️ ${this.timeLeft}s`;

    Net.broadcastState({
      players: this.players, doorOpen: this.doorOpen, doorAlarmTimer: this.doorAlarmTimer,
      alarmMsg: this.alarmMsg, linac: this.linac, stationsProgress: this.stationsProgress,
      score: this.score, timeLeft: this.timeLeft
    });
  },

  isWall(x, y) {
    const gx = Math.floor(x / TILE), gy = Math.floor(y / TILE);
    if (gy < 0 || gy >= MAP_LAYOUT.length || gx < 0 || gx >= MAP_LAYOUT[0].length) return true;
    const ch = MAP_LAYOUT[gy][gx];
    if (ch === 'D') return !this.doorOpen; // 鉛門關閉時不可通行
    return ch !== '.';
  },

  handleInteract(p) {
    // 尋找周圍 1.2 格內的功能機台
    const dirs = [[0,0],[1,0],[-1,0],[0,1],[0,-1]];
    for (let [dx, dy] of dirs) {
      const gx = Math.floor((p.x + dx * 38) / TILE);
      const gy = Math.floor((p.y + dy * 38) / TILE);
      const ch = MAP_LAYOUT[gy]?.[gx];
      if (!ch || !STATIONS[ch]) continue;

      const st = STATIONS[ch];
      const key = `${gx},${gy}`;

      // 1. 報到處領病患
      if (ch === 'B' && !p.item) { p.item = 'NEW'; return; }

      // 2. 飲水機拿水杯 (解膀胱沒漲尿)
      if (ch === 'W' && !p.item) { p.item = 'WATER'; return; }

      // 3. 開關輻射防護鉛門
      if (ch === 'D') {
        if (!p.dashCd) { this.doorOpen = !this.doorOpen; p.dashCd = 20; }
        return;
      }

      // 4. 模具(M) / CT(C) / 計畫室(P) 加工站
      if (['M', 'C', 'P'].includes(ch)) {
        let slot = this.stationsProgress[key];
        if (!slot && p.item === st.from) {
          this.stationsProgress[key] = { state: st.from, prog: 0 };
          p.item = null;
        } else if (slot && slot.state === st.from) {
          slot.prog += 1.8;
          if (slot.prog >= st.time) slot.state = st.to;
        } else if (slot && slot.state === st.to && !p.item) {
          p.item = slot.state;
          delete this.stationsProgress[key];
        }
        return;
      }

      // 5. 直線加速器 LINAC (L)
      if (ch === 'L') {
        if (!this.linac.patient && p.item === 'PLANNED') {
          this.linac.patient = 'READY';
          this.linac.progress = 0;
          p.item = null;
          // 50% 機率觸發搞笑臨床狀況
          if (Math.random() < 0.5) {
            this.linac.event = FUNNY_EVENTS[Math.floor(Math.random() * FUNNY_EVENTS.length)];
          }
        } else if (this.linac.event) {
          if (this.linac.event.fixItem && p.item === this.linac.event.fixItem) {
            p.item = null; this.linac.event = null;
          } else if (this.linac.event.fixHold) {
            this.linac.progress += 2;
            if (this.linac.progress >= 40) { this.linac.event = null; this.linac.progress = 0; }
          }
        }
        return;
      }

      // 6. 控制台 (K) - 出束 Beam On 與連鎖安全檢查
      if (ch === 'K' && this.linac.patient && !this.linac.event) {
        // 檢查治療室 (x > 10*TILE, y > 3*TILE) 內是否還有未撤出的隊友
        const personInside = Object.values(this.players).some(pl => pl.x > 10 * TILE && pl.y > 3 * TILE);
        if (this.doorOpen || personInside) {
          this.doorAlarmTimer = 45;
          this.alarmMsg = this.doorOpen ? '⚠️ 鉛門未關！無法出束！' : '☢️ 治療室內有人！禁止出束！';
          return;
        }
        // 安全無誤，進行高能放射線照射！
        this.linac.progress += 2.2;
        if (this.linac.progress >= 100) {
          this.score++;
          this.linac.patient = null;
          this.linac.progress = 0;
          this.doorOpen = true; // 治療完成自動開門
        }
        return;
      }
    }
  },

  applyState(s) {
    Object.assign(this, s);
    document.getElementById('score').innerText = `治療數: ${this.score} | ⏱️ ${this.timeLeft}s`;
  },

  draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 繪製地圖格子
    for (let y = 0; y < MAP_LAYOUT.length; y++) {
      for (let x = 0; x < MAP_LAYOUT[y].length; x++) {
        const ch = MAP_LAYOUT[y][x];
        const px = x * TILE, py = y * TILE;

        ctx.fillStyle = ch === '#' ? '#1e293b' : '#334155';
        if (x > 10 && y > 3 && ch === '.') ctx.fillStyle = '#1e1b4b'; // 治療室高壓區底色
        ctx.fillRect(px, py, TILE - 1, TILE - 1);

        // 鉛門特殊繪製與紅色警報閃爍
        if (ch === 'D') {
          const isAlarm = this.doorAlarmTimer > 0 && Math.floor(this.doorAlarmTimer / 5) % 2 === 0;
          ctx.fillStyle = isAlarm ? '#ef4444' : (this.doorOpen ? '#10b981' : '#f59e0b');
          ctx.fillRect(px, py, TILE, TILE);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px sans-serif';
          ctx.fillText(this.doorOpen ? '門開' : '門關', px + 10, py + 30);
        } else if (STATIONS[ch]) {
          ctx.font = '24px sans-serif';
          ctx.fillText(STATIONS[ch].icon, px + 11, py + 34);
          // 畫出站點進度條
          const slot = this.stationsProgress[`${x},${y}`];
          if (slot) {
            ctx.fillStyle = slot.state === STATIONS[ch].to ? '#4ade80' : '#fbbf24';
            ctx.fillRect(px + 5, py + 4, (TILE - 10) * Math.min(1, slot.prog / STATIONS[ch].time), 6);
          }
        }
      }
    }

    // 直線加速器病患與出束雷射光束特效
    if (this.linac.patient) {
      ctx.font = '24px sans-serif';
      ctx.fillText('🛌', 13 * TILE + 10, 5 * TILE + 34);
      if (this.linac.event) {
        ctx.fillStyle = '#fca5a5';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(this.linac.event.text, 11 * TILE, 4 * TILE + 20);
      } else if (this.linac.progress > 0) {
        // 照射中藍色契倫科夫輻射光束
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.fillRect(11 * TILE, 4 * TILE, 4 * TILE, 3 * TILE);
      }
    }

    // 繪製 4 名醫療人員
    const ITEM_ICON = { NEW: '🧑‍🦽', MASKED: '🎭', SCANNED: '🩻', PLANNED: '📋', WATER: '🥤' };
    Object.values(this.players).forEach(p => {
      const role = ROLES[p.id] || ROLES[0];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
      ctx.fillStyle = role.color;
      ctx.fill();
      ctx.lineWidth = 2;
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

    // 紅色門禁警報大字提示
    if (this.doorAlarmTimer > 0) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
      ctx.fillRect(180, 190, 440, 60);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(this.alarmMsg, 225, 228);
    }
  },

  loop() {
    if (Net.isHost) this.updateHost();
    this.draw();
    requestAnimationFrame(() => this.loop());
  }
};

// 大廳按鈕綁定
document.getElementById('btn-host').onclick = () => Net.initHost((id) => Game.start(id));
document.getElementById('btn-join').onclick = () => {
  const code = document.getElementById('room-input').value.trim();
  if (/^\d{4}$/.test(code)) Net.initClient(code, (id) => Game.start(id));
  else alert('請輸入 4 位數字房號！');
};

