import React, { useMemo, useRef, useState } from 'react';
import {
  CircleStop,
  FileUp,
  HardDriveUpload,
  Plug,
  RefreshCw,
  Trash2,
  Usb,
} from 'lucide-react';
import { SelectField } from './shared';

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OtaUpgrade() {
  const fileRef = useRef(null);
  const [portLabel, setPortLabel] = useState('未选择串口');
  const [baudRate, setBaudRate] = useState(115200);
  const [firmware, setFirmware] = useState(null);
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('请选择固件文件和串口');
  const [logs, setLogs] = useState([]);

  const supported = useMemo(() => 'serial' in navigator, []);

  function pushLog(message) {
    const at = new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date());
    setLogs((current) => [...current, { id: crypto.randomUUID(), at, message }]);
  }

  async function selectPort() {
    if (!supported) return;
    try {
      const selectedPort = await navigator.serial.requestPort();
      const info = selectedPort.getInfo();
      const vendor = info.usbVendorId ? `VID ${info.usbVendorId.toString(16).toUpperCase()}` : '串口设备';
      const product = info.usbProductId ? `PID ${info.usbProductId.toString(16).toUpperCase()}` : '';
      const label = `${vendor}${product ? ` / ${product}` : ''}`;
      setPortLabel(label);
      setStatus('串口已选择，可以开始升级');
      pushLog(`已选择串口：${label}`);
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
      const info = ports[0].getInfo();
      setPortLabel(info.usbVendorId ? `VID ${info.usbVendorId.toString(16).toUpperCase()}` : '已授权串口');
      setStatus(`发现 ${ports.length} 个已授权串口`);
    } else {
      setStatus('没有发现已授权串口');
    }
  }

  function handleFirmwareChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFirmware(file);
    setStatus(`已选择固件：${file.name}`);
    pushLog(`固件文件：${file.name}（${formatFileSize(file.size)}）`);
    event.target.value = '';
  }

  function clearFirmware() {
    setFirmware(null);
    setProgress(0);
    setStatus('固件已清除');
  }

  function clearLogs() {
    setLogs([]);
  }

  async function startUpgrade() {
    if (!firmware) {
      setStatus('请先选择固件文件');
      return;
    }
    if (portLabel === '未选择串口') {
      setStatus('请先选择串口');
      return;
    }

    setRunning(true);
    setProgress(0);
    setStatus('升级流程开发中，当前为界面占位');
    pushLog('开始 OTA 升级（协议逻辑待接入）');

    // 占位：模拟进度，便于预览 UI
    for (let step = 1; step <= 10; step += 1) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      setProgress(step * 10);
    }

    pushLog('升级流程占位完成，请在此接入实际 OTA 协议');
    setStatus('占位升级完成，请接入实际协议');
    setRunning(false);
  }

  function stopUpgrade() {
    setRunning(false);
    setStatus('升级已取消');
    pushLog('用户取消升级');
  }

  return (
    <div className="ota-upgrade">
      <header className="tool-header">
        <p className="tool-status">{status}</p>
        <div className={`connection-pill ${running ? 'connected' : ''}`}>
          {running ? <HardDriveUpload size={17} /> : <CircleStop size={17} />}
          <span>{running ? '升级中' : '空闲'}</span>
        </div>
      </header>

      <section className="workspace ota-workspace">
        <aside className="side-panel">
          <div className="panel-title">
            <HardDriveUpload size={18} />
            <h2>升级配置</h2>
          </div>

          <div className="ota-firmware-card">
            <div>
              <span>固件文件</span>
              <strong>{firmware ? firmware.name : '未选择'}</strong>
              {firmware && <em>{formatFileSize(firmware.size)}</em>}
            </div>
            <FileUp size={22} />
          </div>

          <div className="button-grid">
            <button className="secondary" onClick={() => fileRef.current?.click()} disabled={running}>
              <FileUp size={16} />
              选择固件
            </button>
            <button className="secondary" onClick={clearFirmware} disabled={!firmware || running}>
              <Trash2 size={16} />
              清除
            </button>
          </div>
          <input ref={fileRef} className="file-input" type="file" accept=".bin,.hex,.elf,.fw" onChange={handleFirmwareChange} />

          <div className="port-card">
            <div>
              <span>串口号</span>
              <strong>{portLabel}</strong>
            </div>
            <Usb size={22} />
          </div>

          <div className="button-grid">
            <button className="secondary" onClick={selectPort} disabled={!supported || running}>
              <Plug size={16} />
              选择串口
            </button>
            <button className="secondary" onClick={refreshPorts} disabled={!supported || running}>
              <RefreshCw size={16} />
              刷新
            </button>
          </div>

          <SelectField label="波特率" value={baudRate} onChange={setBaudRate} options={BAUD_RATES} disabled={running} />

          <div className="button-grid">
            <button className="primary" onClick={startUpgrade} disabled={!firmware || running}>
              <HardDriveUpload size={17} />
              开始升级
            </button>
            <button className="danger" onClick={stopUpgrade} disabled={!running}>
              <CircleStop size={17} />
              取消
            </button>
          </div>

          <div className="ota-progress-block">
            <div className="ota-progress-head">
              <span>升级进度</span>
              <strong>{progress}%</strong>
            </div>
            <div className="ota-progress-track">
              <div className="ota-progress-bar" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </aside>

        <section className="terminal-panel ota-log-panel">
          <div className="panel-toolbar">
            <div className="panel-title">
              <HardDriveUpload size={18} />
              <h2>升级日志</h2>
            </div>
            <button className="secondary compact" onClick={clearLogs}>
              清空日志
            </button>
          </div>
          <div className="terminal ota-log">
            {logs.length === 0 ? (
              <div className="empty-state">等待升级操作...</div>
            ) : (
              logs.map((log) => (
                <div className="log-line sys" key={log.id}>
                  <time>{log.at}</time>
                  <code>{log.message}</code>
                </div>
              ))
            )}
          </div>
        </section>
      </section>
    </div>
  );
}
