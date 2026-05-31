import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Cable, HardDriveUpload, Wrench } from 'lucide-react';
import SerialAssistant from './components/SerialAssistant';
import OtaUpgrade from './components/OtaUpgrade';
import './styles.css';

const TOOLS = [
  { id: 'serial', label: '串口助手', icon: Cable, Component: SerialAssistant },
  { id: 'ota', label: 'OTA 升级', icon: HardDriveUpload, Component: OtaUpgrade },
];

const TAB_STORAGE_KEY = 'device-toolbox.active-tab';

function loadActiveTab() {
  const saved = localStorage.getItem(TAB_STORAGE_KEY);
  return TOOLS.some((tool) => tool.id === saved) ? saved : 'serial';
}

function App() {
  const [activeTab, setActiveTab] = useState(loadActiveTab);

  function switchTab(tabId) {
    setActiveTab(tabId);
    localStorage.setItem(TAB_STORAGE_KEY, tabId);
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">
            <Wrench size={22} />
          </span>
          <div>
            <h1>设备工具箱</h1>
            <p>串口调试 · 固件升级</p>
          </div>
        </div>

        <nav className="tool-tabs" aria-label="工具切换">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                className={`tool-tab ${activeTab === tool.id ? 'active' : ''}`}
                onClick={() => switchTab(tool.id)}
                aria-selected={activeTab === tool.id}
              >
                <Icon size={16} />
                {tool.label}
              </button>
            );
          })}
        </nav>
      </header>

      <div className="tool-panels">
        {TOOLS.map((tool) => (
          <div key={tool.id} className={`tool-panel ${activeTab === tool.id ? 'active' : ''}`} hidden={activeTab !== tool.id}>
            <tool.Component />
          </div>
        ))}
      </div>
    </main>
  );
}

const container = document.getElementById('root');
const root = window.__serialAssistantRoot || createRoot(container);
window.__serialAssistantRoot = root;
root.render(<App />);
