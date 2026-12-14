const TILE = 50; // 16x9 格 (800x450)
const ROLES = [
  { id: 0, name: '醫師 MD', color: '#38bdf8' },
  { id: 1, name: '放射師 RTT', color: '#4ade80' },
  { id: 2, name: '物理師 MP', color: '#c084fc' },
  { id: 3, name: '護理師 RN', color: '#fb7185' }
];

// 地圖代號: .=地板, #=牆壁, B=病患報到處, M=熱塑膜模具站, C=CT模擬機, P=計畫室電腦, W=飲水機(解膀胱沒漲尿), D=輻射防護鉛門, L=直線加速器(LINAC), K=控制台(Beam On)
const MAP_LAYOUT = [
  "################",
  "#B...M....C....#",
  "#..............#",
  "#W...P....###D##",
  "#.........#....#",
  "#.........#..L.#",
  "#.........#....#",
  "#........K######",
  "################"
];

// 病患狀態轉換表 (半還原流程)
const STATIONS = {
  'B': { name: '報到處', icon: '🧑‍🦽', action: 'spawn' },
  'M': { name: '模具室', icon: '🎭', from: 'NEW', to: 'MASKED', time: 40, label: '做熱塑膜' },
  'C': { name: 'CT定位', icon: '🍩', from: 'MASKED', to: 'SCANNED', time: 50, label: 'CT掃描' },
  'P': { name: '計畫室', icon: '💻', from: 'SCANNED', to: 'PLANNED', time: 50, label: '畫靶區算劑量' },
  'W': { name: '飲水機', icon: '🚰', action: 'water', label: '接水杯' },
  'D': { name: '鉛門', icon: '🚪', action: 'door' },
  'L': { name: '加速器', icon: '☢️', action: 'linac' },
  'K': { name: '控制台', icon: '🎛️', action: 'beam' }
};

// 搞笑突發事件 (躺在加速器上機率觸發)
const FUNNY_EVENTS = [
  { id: 'BLADDER', text: '💧膀胱沒漲尿!快拿水', fixItem: 'WATER' },
  { id: 'GAS', text: '💨腸氣太多!長按安撫', fixHold: true }
];
