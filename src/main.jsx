import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Cable,
  CheckCircle2,
  Clock3,
  CircleStop,
  Clipboard,
  Download,
  Eraser,
  FileDown,
  FileUp,
  Pause,
  PanelRightOpen,
  Plug,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  TerminalSquare,
  Trash2,
  Usb,
  X,
} from 'lucide-react';
import './styles.css';

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
const DATA_BITS = [7, 8];
const STOP_BITS = [1, 2];
const PARITY = [
  { label: '无校验', value: 'none' },
  { label: '偶校验', value: 'even' },
  { label: '奇校验', value: 'odd' },
];
const FLOW_CONTROL = [
  { label: '无', value: 'none' },
  { label: '硬件', value: 'hardware' },
];
const LINE_ENDINGS = [
  { label: '无', value: '' },
  { label: 'CRLF', value: '\r\n' },
  { label: 'LF', value: '\n' },
  { label: 'CR', value: '\r' },
];
const RECEIVE_ENCODINGS = [
  { label: 'UTF-8', value: 'utf-8' },
  { label: 'GBK', value: 'gbk' },
];
const QUICK_SEND_STORAGE_KEY = 'serial-assistant.quick-sends';
const DEFAULT_QUICK_SENDS = [
  { id: 'at', label: 'AT', value: 'AT' },
  { id: 'gmr', label: 'AT+GMR', value: 'AT+GMR' },
  { id: 'modbus-read', label: 'Modbus 读保持寄存器', value: '01 03 00 00 00 02 C4 0B' },
  { id: 'frame-aa55', label: '帧头 AA55', value: 'AA 55' },
];

function toHex(bytes) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

function parseHex(input) {
  const compact = input.replace(/0x/gi, '').replace(/[^a-fA-F0-9]/g, '');
  if (!compact) return new Uint8Array();
  if (compact.length % 2 !== 0) {
    throw new Error('HEX 内容必须是偶数位');
  }
  const bytes = compact.match(/.{1,2}/g).map((part) => Number.parseInt(part, 16));
  if (bytes.some((byte) => Number.isNaN(byte))) {
    throw new Error('HEX 内容包含无效字符');
  }
  return new Uint8Array(bytes);
}

function formatTime() {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  }).format(new Date());
}

function createId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadQuickSends() {
  try {
    const saved = localStorage.getItem(QUICK_SEND_STORAGE_KEY);
    if (!saved) return DEFAULT_QUICK_SENDS;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return DEFAULT_QUICK_SENDS;
    return parsed
      .filter((item) => item && typeof item.value === 'string')
      .map((item) => ({
        id: item.id || createId(),
        label: item.label || item.value.slice(0, 18) || '未命名',
        value: item.value,
      }));
  } catch {
    return DEFAULT_QUICK_SENDS;
  }
}

function decodeBytes(bytes, encoding) {
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function sameSerialPort(left, right) {
  if (!left || !right) return false;
  if (left === right) return true;
  const leftInfo = left.getInfo();
  const rightInfo = right.getInfo();
  return (
    leftInfo.usbVendorId &&
    rightInfo.usbVendorId &&
    leftInfo.usbVendorId === rightInfo.usbVendorId &&
    leftInfo.usbProductId === rightInfo.usbProductId
  );
}

function SelectField({ label, value, onChange, options, disabled }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        {options.map((option) => {
          const item = typeof option === 'object' ? option : { label: option, value: option };
          return (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function App() {
  const [port, setPort] = useState(null);
  const [portLabel, setPortLabel] = useState('未选择串口');
  const [isConnected, setIsConnected] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [logs, setLogs] = useState([]);
  const [sendText, setSendText] = useState('');
  const [status, setStatus] = useState('请先选择串口');
  const [baudRate, setBaudRate] = useState(115200);
  const [dataBits, setDataBits] = useState(8);
  const [stopBits, setStopBits] = useState(1);
  const [parity, setParity] = useState('none');
  const [flowControl, setFlowControl] = useState('none');
  const [receiveMode, setReceiveMode] = useState('text');
  const [receiveEncoding, setReceiveEncoding] = useState('utf-8');
  const [sendMode, setSendMode] = useState('text');
  const [lineEnding, setLineEnding] = useState('\r\n');
  const [timestamp, setTimestamp] = useState(true);
  const [timestampTimeoutMs, setTimestampTimeoutMs] = useState(100);
  const [autoScroll, setAutoScroll] = useState(true);
  const [pauseReceive, setPauseReceive] = useState(false);
  const [dtr, setDtr] = useState(false);
  const [rts, setRts] = useState(false);
  const [intervalEnabled, setIntervalEnabled] = useState(false);
  const [intervalMs, setIntervalMs] = useState(1000);
  const [charCount, setCharCount] = useState({ rx: 0, tx: 0 });
  const [quickSends, setQuickSends] = useState(loadQuickSends);
  const [quickSearch, setQuickSearch] = useState('');
  const [newQuickLabel, setNewQuickLabel] = useState('');
  const [newQuickValue, setNewQuickValue] = useState('');
  const [quickDrawerOpen, setQuickDrawerOpen] = useState(false);
  const readerRef = useRef(null);
  const writerRef = useRef(null);
  const logRef = useRef(null);
  const importRef = useRef(null);
  const abortRef = useRef(false);
  const portRef = useRef(null);
  const isConnectedRef = useRef(false);
  const manualDisconnectRef = useRef(false);
  const shouldAutoReconnectRef = useRef(false);
  const reconnectingRef = useRef(false);
  const reconnectTimerRef = useRef(null);
  const serialOptionsRef = useRef({});
  const receiveModeRef = useRef(receiveMode);
  const receiveEncodingRef = useRef(receiveEncoding);
  const pauseReceiveRef = useRef(pauseReceive);
  const timestampTimeoutRef = useRef(timestampTimeoutMs);
  const rxChunksRef = useRef([]);
  const rxByteLengthRef = useRef(0);
  const rxFlushTimerRef = useRef(null);
  const intervalRef = useRef(null);

  const supported = useMemo(() => 'serial' in navigator, []);

  useEffect(() => {
    if (!supported) {
      setStatus('当前浏览器不支持 Web Serial API，请使用 Chrome 或 Edge');
    }
  }, [supported]);

  useEffect(() => {
    portRef.current = port;
  }, [port]);

  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);

  useEffect(() => {
    serialOptionsRef.current = {
      baudRate: Number(baudRate),
      dataBits: Number(dataBits),
      stopBits: Number(stopBits),
      parity,
      flowControl,
    };
  }, [baudRate, dataBits, stopBits, parity, flowControl]);

  useEffect(() => {
    if (autoScroll && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  useEffect(() => {
    receiveModeRef.current = receiveMode;
  }, [receiveMode]);

  useEffect(() => {
    receiveEncodingRef.current = receiveEncoding;
  }, [receiveEncoding]);

  useEffect(() => {
    pauseReceiveRef.current = pauseReceive;
  }, [pauseReceive]);

  useEffect(() => {
    timestampTimeoutRef.current = Number(timestampTimeoutMs) || 0;
  }, [timestampTimeoutMs]);

  useEffect(() => {
    localStorage.setItem(QUICK_SEND_STORAGE_KEY, JSON.stringify(quickSends));
  }, [quickSends]);

  useEffect(() => {
    if (!intervalEnabled || !isConnected) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
      return;
    }

    intervalRef.current = setInterval(() => {
      sendData({ silentEmpty: true });
    }, Math.max(100, Number(intervalMs) || 1000));

    return () => {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [intervalEnabled, intervalMs, isConnected, sendText, sendMode, lineEnding]);

  useEffect(() => {
    return () => {
      clearTimeout(reconnectTimerRef.current);
      clearTimeout(rxFlushTimerRef.current);
      manualDisconnectRef.current = true;
      shouldAutoReconnectRef.current = false;
      disconnectPort();
    };
  }, []);

  useEffect(() => {
    if (!supported) return undefined;

    function handleSerialDisconnect(event) {
      const activePort = portRef.current;
      if (!sameSerialPort(event.target, activePort)) return;
      if (!isConnectedRef.current || manualDisconnectRef.current) return;

      shouldAutoReconnectRef.current = true;
      isConnectedRef.current = false;
      setIsConnected(false);
      setIsReading(false);
      setIntervalEnabled(false);
      pushLog('SYS', '串口已拔出，等待设备重新接入后自动重连');
      setStatus('串口已拔出，等待重插后自动重连');
      try {
        writerRef.current?.releaseLock();
      } catch {
        // The browser may already have released the stream when the device is unplugged.
      }
      writerRef.current = null;
    }

    function handleSerialConnect(event) {
      if (!shouldAutoReconnectRef.current || manualDisconnectRef.current) return;
      if (!sameSerialPort(event.target, portRef.current)) return;

      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => {
        reconnectPort(event.target);
      }, 500);
    }

    navigator.serial.addEventListener('disconnect', handleSerialDisconnect);
    navigator.serial.addEventListener('connect', handleSerialConnect);

    return () => {
      navigator.serial.removeEventListener('disconnect', handleSerialDisconnect);
      navigator.serial.removeEventListener('connect', handleSerialConnect);
    };
  }, [supported]);

  function pushLog(direction, payload, meta = {}) {
    if (direction !== 'RX') {
      flushRxBuffer();
    }

    setLogs((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        direction,
        payload,
        at: formatTime(),
        ...meta,
      },
    ]);
  }

  function appendRxBytes(bytes) {
    rxChunksRef.current.push(bytes.slice());
    rxByteLengthRef.current += bytes.length;
    clearTimeout(rxFlushTimerRef.current);

    const timeout = Math.min(10000, Math.max(0, Number(timestampTimeoutRef.current) || 0));
    if (timeout === 0) {
      flushRxBuffer();
      return;
    }

    rxFlushTimerRef.current = setTimeout(() => {
      flushRxBuffer();
    }, timeout);
  }

  function flushRxBuffer() {
    clearTimeout(rxFlushTimerRef.current);
    rxFlushTimerRef.current = null;

    if (rxByteLengthRef.current === 0) return;

    const bytes = new Uint8Array(rxByteLengthRef.current);
    let offset = 0;
    for (const chunk of rxChunksRef.current) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }

    rxChunksRef.current = [];
    rxByteLengthRef.current = 0;

    const payload = receiveModeRef.current === 'hex' ? toHex(bytes) : decodeBytes(bytes, receiveEncodingRef.current);
    setLogs((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        direction: 'RX',
        payload,
        at: formatTime(),
        bytes: bytes.length,
      },
    ]);
  }

  function updateTimestampTimeout(value) {
    const number = Number(value);
    if (Number.isNaN(number)) {
      setTimestampTimeoutMs(0);
      return;
    }
    setTimestampTimeoutMs(Math.min(10000, Math.max(0, number)));
  }

  async function selectPort() {
    if (!supported) return;
    try {
      const selectedPort = await navigator.serial.requestPort();
      setPort(selectedPort);
      const info = selectedPort.getInfo();
      const vendor = info.usbVendorId ? `VID ${info.usbVendorId.toString(16).toUpperCase()}` : '串口设备';
      const product = info.usbProductId ? `PID ${info.usbProductId.toString(16).toUpperCase()}` : '';
      setPortLabel(`${vendor}${product ? ` / ${product}` : ''}`);
      setStatus('串口已选择，可以连接');
    } catch (error) {
      if (error.name !== 'NotFoundError') {
        setStatus(error.message);
      }
    }
  }

  async function refreshPorts() {
    if (!supported) return;
    const ports = await navigator.serial.getPorts();
    if (ports.length > 0) {
      setPort(ports[0]);
      const info = ports[0].getInfo();
      setPortLabel(info.usbVendorId ? `VID ${info.usbVendorId.toString(16).toUpperCase()}` : '已授权串口');
      setStatus(`发现 ${ports.length} 个已授权串口`);
    } else {
      setStatus('没有发现已授权串口，请点击选择串口');
    }
  }

  async function connectPort() {
    const activePort = portRef.current;
    if (!activePort) {
      setStatus('请先选择串口');
      return;
    }

    try {
      manualDisconnectRef.current = false;
      await activePort.open(serialOptionsRef.current);
      writerRef.current = activePort.writable.getWriter();
      abortRef.current = false;
      shouldAutoReconnectRef.current = true;
      isConnectedRef.current = true;
      setIsConnected(true);
      setStatus(`已连接，波特率 ${serialOptionsRef.current.baudRate}`);
      readLoop(activePort);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function reconnectPort(nextPort) {
    if (reconnectingRef.current || !shouldAutoReconnectRef.current || manualDisconnectRef.current) return;
    reconnectingRef.current = true;
    try {
      setPort(nextPort);
      portRef.current = nextPort;
      setStatus('检测到串口重新接入，正在自动重连...');
      await nextPort.open(serialOptionsRef.current);
      writerRef.current = nextPort.writable.getWriter();
      abortRef.current = false;
      isConnectedRef.current = true;
      setIsConnected(true);
      setIsReading(false);
      shouldAutoReconnectRef.current = true;
      pushLog('SYS', `串口已自动重连，波特率 ${serialOptionsRef.current.baudRate}`);
      setStatus(`已自动重连，波特率 ${serialOptionsRef.current.baudRate}`);
      readLoop(nextPort);
    } catch (error) {
      setStatus(`自动重连失败：${error.message}`);
      pushLog('SYS', `自动重连失败：${error.message}`);
    } finally {
      reconnectingRef.current = false;
    }
  }

  async function readLoop(activePort) {
    setIsReading(true);
    while (activePort.readable && !abortRef.current) {
      const reader = activePort.readable.getReader();
      readerRef.current = reader;
      try {
        while (!abortRef.current) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            setCharCount((current) => ({ ...current, rx: current.rx + value.length }));
            if (pauseReceiveRef.current) continue;
            appendRxBytes(value);
          }
        }
      } catch (error) {
        if (!abortRef.current) {
          pushLog('SYS', error.message);
        }
      } finally {
        flushRxBuffer();
        reader.releaseLock();
        readerRef.current = null;
      }
    }
    setIsReading(false);
  }

  async function disconnectPort() {
    manualDisconnectRef.current = true;
    shouldAutoReconnectRef.current = false;
    isConnectedRef.current = false;
    clearTimeout(reconnectTimerRef.current);
    flushRxBuffer();
    abortRef.current = true;
    try {
      await readerRef.current?.cancel();
    } catch {
      // Reader can already be closed by the browser when a USB device is removed.
    }
    try {
      writerRef.current?.releaseLock();
      writerRef.current = null;
      if (port?.readable || port?.writable) {
        await port.close();
      }
    } catch (error) {
      setStatus(error.message);
      return;
    }
    setIsConnected(false);
    setIsReading(false);
    setIntervalEnabled(false);
    if (port) setStatus('已断开连接');
  }

  async function sendData(options = {}) {
    if (!writerRef.current || !isConnected) {
      if (!options.silentEmpty) setStatus('串口未连接');
      return;
    }

    try {
      if (!sendText) return;
      const normalized = sendMode === 'text' ? `${sendText}${lineEnding}` : sendText;
      const bytes = sendMode === 'hex' ? parseHex(normalized) : new TextEncoder().encode(normalized);
      if (bytes.length === 0) return;
      await writerRef.current.write(bytes);
      setCharCount((current) => ({ ...current, tx: current.tx + bytes.length }));
      pushLog('TX', sendMode === 'hex' ? toHex(bytes) : normalized, { bytes: bytes.length });
      if (!options.silentEmpty) setStatus(`已发送 ${bytes.length} 字节`);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function updateSignals(nextSignals) {
    const nextDtr = nextSignals.dtr ?? dtr;
    const nextRts = nextSignals.rts ?? rts;
    setDtr(nextDtr);
    setRts(nextRts);

    if (!port || !isConnected || typeof port.setSignals !== 'function') return;
    try {
      await port.setSignals({ dataTerminalReady: nextDtr, requestToSend: nextRts });
      setStatus(`控制线已更新：DTR ${nextDtr ? 'ON' : 'OFF'} / RTS ${nextRts ? 'ON' : 'OFF'}`);
    } catch (error) {
      setStatus(error.message);
    }
  }

  function clearLogs() {
    setLogs([]);
    clearTimeout(rxFlushTimerRef.current);
    rxFlushTimerRef.current = null;
    rxChunksRef.current = [];
    rxByteLengthRef.current = 0;
    setCharCount({ rx: 0, tx: 0 });
  }

  async function copyLogs() {
    const content = logs.map((log) => `[${log.at}] ${log.direction} ${log.payload}`).join('\n');
    await navigator.clipboard.writeText(content);
    setStatus('日志已复制');
  }

  function downloadLogs() {
    const content = logs.map((log) => `[${log.at}] ${log.direction} ${log.payload}`).join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `serial-log-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function addQuickSend() {
    const value = newQuickValue.trim();
    if (!value) {
      setStatus('请输入固定发送内容');
      return;
    }
    const label = newQuickLabel.trim() || value.slice(0, 24);
    setQuickSends((current) => [...current, { id: createId(), label, value }]);
    setNewQuickLabel('');
    setNewQuickValue('');
    setStatus('固定发送字符已添加');
  }

  function updateQuickSend(id, patch) {
    setQuickSends((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function deleteQuickSend(id) {
    setQuickSends((current) => current.filter((item) => item.id !== id));
    setStatus('固定发送字符已删除');
  }

  function exportQuickSends() {
    const blob = new Blob([JSON.stringify(quickSends, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `serial-quick-sends-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importQuickSends(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('导入文件必须是数组格式');
      const nextItems = parsed
        .filter((item) => item && typeof item.value === 'string')
        .map((item) => ({
          id: item.id || createId(),
          label: item.label || item.value.slice(0, 24) || '未命名',
          value: item.value,
        }));
      setQuickSends(nextItems);
      setStatus(`已导入 ${nextItems.length} 条固定发送字符`);
    } catch (error) {
      setStatus(`导入失败：${error.message}`);
    } finally {
      event.target.value = '';
    }
  }

  const visibleQuickSends = quickSends.filter((item) => {
    const keyword = quickSearch.trim().toLowerCase();
    if (!keyword) return true;
    return `${item.label} ${item.value}`.toLowerCase().includes(keyword);
  });

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">
            <Cable size={22} />
          </span>
          <div>
            <h1>串口助手</h1>
            <p>{status}</p>
          </div>
        </div>
        <div className={`connection-pill ${isConnected ? 'connected' : ''}`}>
          {isConnected ? <CheckCircle2 size={17} /> : <CircleStop size={17} />}
          <span>{isConnected ? '已连接' : '未连接'}</span>
        </div>
      </header>

      <section className="workspace">
        <aside className="side-panel">
          <div className="panel-title">
            <Settings2 size={18} />
            <h2>串口配置</h2>
          </div>

          <div className="port-card">
            <div>
              <span>串口号</span>
              <strong>{portLabel}</strong>
            </div>
            <Usb size={22} />
          </div>

          <div className="button-grid">
            <button className="secondary" onClick={selectPort} disabled={!supported || isConnected}>
              <Plug size={16} />
              选择串口
            </button>
            <button className="secondary" onClick={refreshPorts} disabled={!supported || isConnected}>
              <RefreshCw size={16} />
              刷新
            </button>
          </div>

          <SelectField label="波特率" value={baudRate} onChange={setBaudRate} options={BAUD_RATES} disabled={isConnected} />
          <SelectField label="数据位" value={dataBits} onChange={setDataBits} options={DATA_BITS} disabled={isConnected} />
          <SelectField label="停止位" value={stopBits} onChange={setStopBits} options={STOP_BITS} disabled={isConnected} />
          <SelectField label="校验位" value={parity} onChange={setParity} options={PARITY} disabled={isConnected} />
          <SelectField label="流控制" value={flowControl} onChange={setFlowControl} options={FLOW_CONTROL} disabled={isConnected} />

          <div className="line-control">
            <span>控制线</span>
            <div className="control-toggles">
              <Toggle checked={dtr} onChange={(checked) => updateSignals({ dtr: checked })} label="DTR" />
              <Toggle checked={rts} onChange={(checked) => updateSignals({ rts: checked })} label="RTS" />
            </div>
          </div>

          <div className="button-grid">
            <button className="primary" onClick={connectPort} disabled={!supported || isConnected}>
              <Plug size={17} />
              连接
            </button>
            <button className="danger" onClick={disconnectPort} disabled={!isConnected}>
              <CircleStop size={17} />
              断开
            </button>
          </div>

          <div className="stats">
            <div>
              <span>接收</span>
              <strong>{charCount.rx}</strong>
            </div>
            <div>
              <span>发送</span>
              <strong>{charCount.tx}</strong>
            </div>
            <div>
              <span>读取</span>
              <strong>{isReading ? '运行中' : '空闲'}</strong>
            </div>
          </div>
        </aside>

        <section className="terminal-panel">
          <div className="panel-toolbar">
            <div className="panel-title">
              <TerminalSquare size={18} />
              <h2>数据监视</h2>
            </div>
            <div className="toolbar-actions">
              <SelectField
                label="显示编码"
                value={receiveEncoding}
                onChange={(value) => {
                  flushRxBuffer();
                  setReceiveEncoding(value);
                }}
                options={RECEIVE_ENCODINGS}
                disabled={receiveMode === 'hex'}
              />
              <div className="segmented">
                <button
                  className={receiveMode === 'text' ? 'active' : ''}
                  onClick={() => {
                    flushRxBuffer();
                    setReceiveMode('text');
                  }}
                >
                  文本
                </button>
                <button
                  className={receiveMode === 'hex' ? 'active' : ''}
                  onClick={() => {
                    flushRxBuffer();
                    setReceiveMode('hex');
                  }}
                >
                  HEX
                </button>
              </div>
              <button className="icon-button" onClick={copyLogs} title="复制日志">
                <Clipboard size={16} />
              </button>
              <button className="icon-button" onClick={downloadLogs} title="下载日志">
                <Download size={16} />
              </button>
              <button className="icon-button" onClick={clearLogs} title="清空日志">
                <Eraser size={16} />
              </button>
              <button className="secondary compact" onClick={() => setQuickDrawerOpen(true)}>
                <PanelRightOpen size={16} />
                固定发送
              </button>
            </div>
          </div>

          <div className="monitor-layout">
            <div className="monitor-main">
              <div className="terminal" ref={logRef}>
                {logs.length === 0 ? (
                  <div className="empty-state">等待串口数据...</div>
                ) : (
                  logs.map((log) => (
                    <div className={`log-line ${log.direction.toLowerCase()}`} key={log.id}>
                      {timestamp && <time>{log.at}</time>}
                      <span className="direction">{log.direction}</span>
                      <code>{log.payload}</code>
                    </div>
                  ))
                )}
              </div>

              <div className="options-row">
                <Toggle checked={timestamp} onChange={setTimestamp} label="时间戳" />
                <label className="timeout-field">
                  <span>分帧超时</span>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    value={timestampTimeoutMs}
                    onChange={(event) => {
                      flushRxBuffer();
                      updateTimestampTimeout(event.target.value);
                    }}
                  />
                  <em>ms</em>
                </label>
                <Toggle checked={autoScroll} onChange={setAutoScroll} label="自动滚动" />
                <button className="secondary compact" onClick={() => setPauseReceive((value) => !value)}>
                  {pauseReceive ? <Play size={16} /> : <Pause size={16} />}
                  {pauseReceive ? '继续接收' : '暂停显示'}
                </button>
              </div>
            </div>
          </div>

          <div className="send-panel">
            <div className="send-head">
              <div className="segmented">
                <button className={sendMode === 'text' ? 'active' : ''} onClick={() => setSendMode('text')}>
                  文本发送
                </button>
                <button className={sendMode === 'hex' ? 'active' : ''} onClick={() => setSendMode('hex')}>
                  HEX发送
                </button>
              </div>
              <SelectField label="结尾符" value={lineEnding} onChange={setLineEnding} options={LINE_ENDINGS} disabled={sendMode === 'hex'} />
            </div>
            <div className="send-box">
              <textarea
                value={sendText}
                onChange={(event) => setSendText(event.target.value)}
                placeholder={sendMode === 'hex' ? '例如：01 03 00 00 00 02' : '输入要发送的数据'}
              />
              <div className="send-actions">
                <button className="send-button" onClick={() => sendData()} disabled={!isConnected || sendText.length === 0}>
                  <Send size={18} />
                  发送
                </button>
                <label className="interval-box">
                  <span>
                    <Clock3 size={15} />
                    定时
                  </span>
                  <input
                    type="number"
                    min="100"
                    step="100"
                    value={intervalMs}
                    onChange={(event) => setIntervalMs(event.target.value)}
                  />
                  <em>ms</em>
                </label>
                <button
                  className={`secondary ${intervalEnabled ? 'running' : ''}`}
                  onClick={() => setIntervalEnabled((value) => !value)}
                  disabled={!isConnected || sendText.length === 0}
                >
                  {intervalEnabled ? <Pause size={16} /> : <Play size={16} />}
                  {intervalEnabled ? '停止定时' : '开始定时'}
                </button>
              </div>
            </div>
          </div>
        </section>
      </section>

      <button
        className={`quick-drawer-tab ${quickDrawerOpen ? 'hidden' : ''}`}
        onClick={() => setQuickDrawerOpen(true)}
        title="展开固定发送字符"
      >
        <PanelRightOpen size={18} />
        固定发送
      </button>

      <div className={`drawer-scrim ${quickDrawerOpen ? 'open' : ''}`} onClick={() => setQuickDrawerOpen(false)} />
      <aside className={`quick-drawer ${quickDrawerOpen ? 'open' : ''}`} aria-hidden={!quickDrawerOpen}>
        <div className="quick-manager drawer-manager">
          <div className="quick-manager-head">
            <strong>固定发送字符</strong>
            <button className="icon-button" onClick={() => setQuickDrawerOpen(false)} title="收起">
              <X size={17} />
            </button>
          </div>
          <div className="quick-tools">
            <label className="search-box">
              <Search size={15} />
              <input value={quickSearch} onChange={(event) => setQuickSearch(event.target.value)} placeholder="查找" />
            </label>
            <button className="secondary compact" onClick={() => importRef.current?.click()} title="导入固定发送字符">
              <FileUp size={16} />
              导入
            </button>
            <button className="secondary compact" onClick={exportQuickSends} title="导出固定发送字符">
              <FileDown size={16} />
              导出
            </button>
            <input ref={importRef} className="file-input" type="file" accept="application/json,.json" onChange={importQuickSends} />
          </div>

          <div className="quick-add">
            <input value={newQuickLabel} onChange={(event) => setNewQuickLabel(event.target.value)} placeholder="名称" />
            <input value={newQuickValue} onChange={(event) => setNewQuickValue(event.target.value)} placeholder="内容" />
            <button className="primary compact" onClick={addQuickSend}>
              <Plus size={16} />
              添加
            </button>
          </div>

          <div className="quick-list">
            {visibleQuickSends.length === 0 ? (
              <div className="quick-empty">没有匹配的固定发送字符</div>
            ) : (
              visibleQuickSends.map((item) => (
                <div className="quick-row" key={item.id}>
                  <input
                    value={item.label}
                    onChange={(event) => updateQuickSend(item.id, { label: event.target.value })}
                    aria-label="固定发送名称"
                  />
                  <input
                    value={item.value}
                    onChange={(event) => updateQuickSend(item.id, { value: event.target.value })}
                    aria-label="固定发送内容"
                  />
                  <button className="secondary compact" onClick={() => setSendText(item.value)}>
                    选用
                  </button>
                  <button className="icon-button" onClick={() => deleteQuickSend(item.id)} title="删除">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </main>
  );
}

const container = document.getElementById('root');
const root = window.__serialAssistantRoot || createRoot(container);
window.__serialAssistantRoot = root;
root.render(<App />);
