const { ipcRenderer } = require('electron');

// 演讲类型配置
const speechTypes = {
  tableTopics: { name: '即兴演讲', green: 60, yellow: 90, red: 120, grace: 150 },
  prepared: { name: '备稿演讲', green: 300, yellow: 360, red: 420, grace: 450 },
  evaluation: { name: '评论演讲', green: 120, yellow: 150, red: 180, grace: 210 },
  custom: { name: '自定义', green: 0, yellow: 0, red: 0, grace: 0 }
};

// 状态变量
let timer;
let timeElapsed = 0;
let isRunning = false;
let currentSpeechType = 'prepared';
let speakers = [];
let currentSpeakerIndex = -1;
let records = [];
let startTime = null;
let continuousBeepInterval = null;

// DOM 元素
const timeDisplay = document.getElementById('time');
const currentSpeakerDisplay = document.getElementById('currentSpeaker');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');
const resetBtn = document.getElementById('resetBtn');
const nextBtn = document.getElementById('nextBtn');
const speechTypeSelect = document.getElementById('speechType');
const customSettings = document.getElementById('customSettings');
const customGreen = document.getElementById('customGreen');
const customYellow = document.getElementById('customYellow');
const customRed = document.getElementById('customRed');
const greenLight = document.getElementById('greenLight');
const yellowLight = document.getElementById('yellowLight');
const redLight = document.getElementById('redLight');
const speakerNameInput = document.getElementById('speakerName');
const addSpeakerBtn = document.getElementById('addSpeakerBtn');
const speakerList = document.getElementById('speakerList');
const recordsBody = document.getElementById('recordsBody');
const clearRecordsBtn = document.getElementById('clearRecordsBtn');

// 音频上下文（用于生成提示音）
let audioContext;
let hasPlayedGreen = false;
let hasPlayedYellow = false;
let hasPlayedRed = false;

// 初始化
function init() {
  loadFromLocalStorage();
  renderSpeakerList();
  renderRecords();
  updateDisplay();
}

// 格式化时间显示
function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// 更新显示
function updateDisplay() {
  timeDisplay.textContent = formatTime(timeElapsed);

  if (currentSpeakerIndex >= 0 && currentSpeakerIndex < speakers.length) {
    currentSpeakerDisplay.textContent = speakers[currentSpeakerIndex];
  } else {
    currentSpeakerDisplay.textContent = '等待开始';
  }
}

// 获取当前演讲类型配置
function getCurrentConfig() {
  if (currentSpeechType === 'custom') {
    const green = parseInt(customGreen.value) || 60;
    const yellow = parseInt(customYellow.value) || 90;
    const red = parseInt(customRed.value) || 120;
    return {
      name: '自定义',
      green: green,
      yellow: yellow,
      red: red,
      grace: red + 30
    };
  }
  return speechTypes[currentSpeechType];
}

// 更新信号灯和背景
function updateLights() {
  const config = getCurrentConfig();

  // 重置所有灯
  greenLight.classList.remove('active');
  yellowLight.classList.remove('active');
  redLight.classList.remove('active');
  document.body.classList.remove('bg-green', 'bg-yellow', 'bg-red', 'bg-overtime');

  // 停止之前的持续提示音
  if (continuousBeepInterval) {
    clearInterval(continuousBeepInterval);
    continuousBeepInterval = null;
  }

  if (timeElapsed >= config.grace) {
    // 超过 Grace Period - 持续提醒
    redLight.classList.add('active');
    document.body.classList.add('bg-overtime');

    if (isRunning && !continuousBeepInterval) {
      // 立即播放一次
      playBeep(1000, 300);
      // 每2秒持续播放提示音
      continuousBeepInterval = setInterval(() => {
        playBeep(1000, 300);
      }, 2000);
    }
  } else if (timeElapsed >= config.red) {
    // 红灯
    redLight.classList.add('active');
    document.body.classList.add('bg-red');

    if (!hasPlayedRed && isRunning) {
      playBeep(800);
      hasPlayedRed = true;
    }
  } else if (timeElapsed >= config.yellow) {
    // 黄灯
    yellowLight.classList.add('active');
    document.body.classList.add('bg-yellow');

    if (!hasPlayedYellow && isRunning) {
      playBeep(600);
      hasPlayedYellow = true;
    }
  } else if (timeElapsed >= config.green) {
    // 绿灯
    greenLight.classList.add('active');
    document.body.classList.add('bg-green');

    if (!hasPlayedGreen && isRunning) {
      playBeep(400);
      hasPlayedGreen = true;
    }
  }
}

// 播放提示音
function playBeep(frequency = 440, duration = 200) {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }

  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();

  oscillator.connect(gainNode);
  gainNode.connect(audioContext.destination);

  oscillator.frequency.value = frequency;
  oscillator.type = 'sine';

  gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration / 1000);

  oscillator.start(audioContext.currentTime);
  oscillator.stop(audioContext.currentTime + duration / 1000);
}

// 开始计时
function startTimer() {
  if (!isRunning) {
    // 如果是第一次开始且没有选择演讲者，自动选择第一位
    if (timeElapsed === 0 && currentSpeakerIndex === -1 && speakers.length > 0) {
      currentSpeakerIndex = 0;
      renderSpeakerList();
    }

    // 记录开始时间
    if (timeElapsed === 0) {
      startTime = new Date();
    }

    isRunning = true;
    startBtn.disabled = true;
    pauseBtn.disabled = false;
    speechTypeSelect.disabled = true;

    timer = setInterval(() => {
      timeElapsed++;
      updateDisplay();
      updateLights();
    }, 1000);
  }
}

// 暂停计时
function pauseTimer() {
  if (isRunning) {
    clearInterval(timer);
    isRunning = false;
    startBtn.disabled = false;
    pauseBtn.disabled = true;

    // 停止持续提示音
    if (continuousBeepInterval) {
      clearInterval(continuousBeepInterval);
      continuousBeepInterval = null;
    }
  }
}

// 重置计时
function resetTimer() {
  clearInterval(timer);
  isRunning = false;
  timeElapsed = 0;
  startTime = null;
  hasPlayedGreen = false;
  hasPlayedYellow = false;
  hasPlayedRed = false;

  // 停止持续提示音
  if (continuousBeepInterval) {
    clearInterval(continuousBeepInterval);
    continuousBeepInterval = null;
  }

  startBtn.disabled = false;
  pauseBtn.disabled = true;
  speechTypeSelect.disabled = false;

  updateDisplay();
  updateLights();
}

// 下一位演讲者
function nextSpeaker() {
  // 保存当前记录
  if (currentSpeakerIndex >= 0 && timeElapsed > 0) {
    saveRecord();
  }

  // 切换到下一位
  if (speakers.length > 0) {
    currentSpeakerIndex = (currentSpeakerIndex + 1) % speakers.length;
    renderSpeakerList();
  }

  // 重置计时器
  resetTimer();

  // 自动开始下一位的计时
  if (speakers.length > 0 && currentSpeakerIndex >= 0) {
    setTimeout(() => {
      startTimer();
    }, 500);
  }
}

// 保存计时记录
function saveRecord() {
  if (currentSpeakerIndex < 0 || currentSpeakerIndex >= speakers.length) return;

  const config = getCurrentConfig();
  const speakerName = speakers[currentSpeakerIndex];
  const endTime = new Date();
  const status = timeElapsed <= config.red ? 'on-time' : 'overtime';

  const record = {
    speaker: speakerName,
    type: config.name,
    time: formatTime(timeElapsed),
    startTime: startTime ? startTime.toLocaleTimeString('zh-CN', { hour12: false }) : '-',
    endTime: endTime.toLocaleTimeString('zh-CN', { hour12: false }),
    status: status,
    timestamp: new Date().toISOString()
  };

  records.push(record);
  saveToLocalStorage();
  renderRecords();
}

// 添加演讲者
function addSpeaker() {
  const name = speakerNameInput.value.trim();
  if (name && !speakers.includes(name)) {
    speakers.push(name);
    speakerNameInput.value = '';
    renderSpeakerList();
    saveToLocalStorage();
  }
}

// 删除演讲者
function deleteSpeaker(index) {
  speakers.splice(index, 1);
  if (currentSpeakerIndex >= speakers.length) {
    currentSpeakerIndex = speakers.length - 1;
  }
  renderSpeakerList();
  saveToLocalStorage();
}

// 渲染演讲者列表
function renderSpeakerList() {
  speakerList.innerHTML = '';

  if (speakers.length === 0) {
    speakerList.innerHTML = '<li style="text-align: center; color: #999; padding: 10px;">暂无演讲者</li>';
    return;
  }

  speakers.forEach((speaker, index) => {
    const li = document.createElement('li');
    li.className = 'speaker-item';
    if (index === currentSpeakerIndex) {
      li.classList.add('current');
    }

    const nameSpan = document.createElement('span');
    nameSpan.className = 'speaker-name';
    nameSpan.textContent = speaker;

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-btn';
    deleteBtn.textContent = '删除';
    deleteBtn.onclick = () => deleteSpeaker(index);

    li.appendChild(nameSpan);
    li.appendChild(deleteBtn);
    speakerList.appendChild(li);
  });

  updateDisplay();
}

// 渲染计时记录
function renderRecords() {
  recordsBody.innerHTML = '';

  if (records.length === 0) {
    recordsBody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #999;">暂无记录</td></tr>';
    return;
  }

  records.forEach(record => {
    const tr = document.createElement('tr');

    const statusText = record.status === 'on-time' ? '正常' : '超时';
    const statusClass = record.status === 'on-time' ? 'on-time' : 'overtime';

    tr.innerHTML = `
      <td>${record.speaker}</td>
      <td>${record.type}</td>
      <td>${record.startTime}</td>
      <td>${record.endTime}</td>
      <td>${record.time}</td>
      <td><span class="status-badge ${statusClass}">${statusText}</span></td>
    `;

    recordsBody.appendChild(tr);
  });
}

// 清空记录
function clearRecords() {
  if (confirm('确定要清空所有计时记录吗？')) {
    records = [];
    saveToLocalStorage();
    renderRecords();
  }
}

// 保存到 localStorage
function saveToLocalStorage() {
  localStorage.setItem('toastmasters_speakers', JSON.stringify(speakers));
  localStorage.setItem('toastmasters_records', JSON.stringify(records));
}

// 从 localStorage 加载
function loadFromLocalStorage() {
  const savedSpeakers = localStorage.getItem('toastmasters_speakers');
  const savedRecords = localStorage.getItem('toastmasters_records');

  if (savedSpeakers) {
    speakers = JSON.parse(savedSpeakers);
  }

  if (savedRecords) {
    records = JSON.parse(savedRecords);
  }
}

// 事件监听
startBtn.addEventListener('click', startTimer);
pauseBtn.addEventListener('click', pauseTimer);
resetBtn.addEventListener('click', resetTimer);
nextBtn.addEventListener('click', nextSpeaker);
addSpeakerBtn.addEventListener('click', addSpeaker);
clearRecordsBtn.addEventListener('click', clearRecords);

speakerNameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    addSpeaker();
  }
});

speechTypeSelect.addEventListener('change', (e) => {
  currentSpeechType = e.target.value;
  customSettings.style.display = currentSpeechType === 'custom' ? 'flex' : 'none';
  if (!isRunning) {
    updateLights();
  }
});

// 初始化
init();
