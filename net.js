const Net = {
  peer: null,
  isHost: false,
  myId: 0,
  conns: [],
  hostConn: null,
  roomCode: '',

  initHost(onStart) {
    this.isHost = true;
    this.myId = 0;
    this.roomCode = Math.floor(1000 + Math.random() * 9000).toString();
    this.peer = new Peer('RT-GAME-' + this.roomCode);

    this.peer.on('open', () => {
      document.getElementById('lobby').classList.add('hidden');
      document.getElementById('game-ui').classList.remove('hidden');
      document.getElementById('room-display').innerText = `房號: ${this.roomCode} (房主)`;
      onStart(0);
    });

    this.peer.on('connection', (conn) => {
      if (this.conns.length >= 3) { conn.close(); return; }
      const pid = this.conns.length + 1;
      this.conns.push({ pid, conn });
      conn.on('open', () => conn.send({ type: 'INIT', pid }));
      conn.on('data', (data) => {
        if (data.type === 'INPUT') Game.inputs[pid] = data.input;
      });
      conn.on('close', () => {
        this.conns = this.conns.filter(c => c.pid !== pid);
        delete Game.players[pid];
      });
    });

    this.peer.on('error', () => alert('房號衝突或連線異常，請重新整理再試'));
  },

  initClient(code, onStart) {
    this.isHost = false;
    this.roomCode = code;
    this.peer = new Peer();

    this.peer.on('open', () => {
      this.hostConn = this.peer.connect('RT-GAME-' + code);
      this.hostConn.on('open', () => {
        document.getElementById('lobby-msg').innerText = '已連上治療室，等待進入...';
      });
      this.hostConn.on('data', (data) => {
        if (data.type === 'INIT') {
          this.myId = data.pid;
          document.getElementById('lobby').classList.add('hidden');
          document.getElementById('game-ui').classList.remove('hidden');
          document.getElementById('room-display').innerText = `房號: ${code} (${ROLES[this.myId].name})`;
          onStart(this.myId);
        } else if (data.type === 'STATE') {
          Game.applyState(data.state);
        }
      });
      this.hostConn.on('error', () => alert('找不到該房號！'));
    });
  },

  sendInput(input) {
    if (this.isHost) Game.inputs[0] = input;
    else if (this.hostConn && this.hostConn.open) this.hostConn.send({ type: 'INPUT', input });
  },

  broadcastState(state) {
    if (!this.isHost) return;
    this.conns.forEach(c => { if (c.conn.open) c.conn.send({ type: 'STATE', state }); });
  }
};

