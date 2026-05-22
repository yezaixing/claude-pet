# 🐾 Companion — AI 桌面宠物

**一个会主动关心你的桌面数字伙伴。** 基于 Electron + React + TypeScript 构建，能感知你当前在做什么，在合适的时机主动发起对话，提供情绪价值。

## ✨ 特性

- **🪟 桌面悬浮窗** — 宠物常驻桌面，透明背景 + 点击穿透，不干扰正常操作
- **👁️ 活动感知** — 自动识别活跃窗口，通过 LLM 分析你正在做什么（写代码、看视频、听音乐...）
- **💬 主动对话** — 在以下场景自动触发陪伴：
  - 从工作态切出休息时 → 休息关怀
  - 打开音乐/娱乐应用 → 音乐陪伴
  - 连续深度工作超过 45 分钟 → 心流关怀
  - 频繁切换窗口/焦虑 → 安抚陪伴
  - 深夜仍在工作 → 深夜关怀
- **🤖 LLM 自由发言** — 可配置 LLM 定时自主决定是否说话及说什么（支持 DeepSeek 等 OpenAI 兼容 API）
- **🔊 GSVI 语音合成** — 集成 GPT-SoVITS-Inference，支持中文 TTS 语音输出
- **📊 管理面板** — 独立窗口，实时查看宠物状态、对话日志、调整配置
- **🔒 隐私优先** — 所有监听数据仅存本地 JSON，不上传任何服务器（LLM API 调用除外）

## 🖼️ 截图

> 运行 `npm run dev` 后，宠物会出现在桌面右下角，管理面板可通过右键菜单打开。

## 🏗️ 技术栈

| 层 | 技术 |
|---|------|
| 桌面壳 | Electron |
| 渲染引擎 | React 18 + TypeScript |
| 样式 | Tailwind CSS |
| 动画 | Framer Motion + Lottie |
| 状态管理 | Zustand |
| 窗口监听 | active-win |
| LLM | OpenAI 兼容 API（DeepSeek / Claude 等） |
| TTS | GPT-SoVITS-Inference (GSVI) |

## 📁 项目结构

```
companion/
├── main/                       # Electron 主进程
│   ├── index.ts                # 主入口、窗口管理、IPC 桥接
│   ├── preload.ts              # 预加载脚本（contextBridge）
│   ├── ElectronPlatformAdapter.ts  # 平台适配实现
│   ├── PythonManager.ts        # GSVI Python 进程管理
│   ├── TTSManager.ts           # TTS 音频生成
│   └── ClaudeWatcher.ts        # Claude Code 会话监听
├── renderer/                   # React 渲染进程
│   ├── App.tsx                 # 主宠物窗口逻辑
│   ├── store.ts                # Zustand 全局状态
│   ├── components/
│   │   ├── PetAvatar.tsx       # 宠物动画形象
│   │   ├── ChatBubble.tsx      # 对话气泡组件
│   │   ├── ManagementPanel.tsx # 管理面板（配置、日志、聊天）
│   │   └── MiniClaudePanel.tsx # Claude 会话面板
│   ├── hooks/                  # 自定义 hooks
│   ├── styles/                 # Tailwind 样式
│   └── public/                 # 宠物动画资源
├── shared/                     # 跨平台纯逻辑（零 Electron 依赖）
│   ├── brain/
│   │   ├── ActivityAnalyzer.ts # LLM 活动分析
│   │   ├── DialogueManager.ts  # 对话管理（LLM + 模板）
│   │   ├── LLMClient.ts        # LLM API 客户端
│   │   ├── MemoryStore.ts      # 本地记忆存储
│   │   ├── PersonaEngine.ts    # 桌宠人格配置
│   │   └── SessionStateEngine.ts
│   ├── config/
│   │   └── PetConfig.ts        # 所有配置类型与默认值
│   ├── engine/
│   │   ├── InteractionDecider.ts  # 交互决策引擎
│   │   ├── SystemListener.ts      # 系统事件监听
│   │   └── UserStateEngine.ts     # 用户状态分析
│   └── platform/
│       └── PlatformAdapter.ts     # 平台抽象接口
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## 🚀 安装与运行

### 环境要求

- **Node.js** >= 18
- **Windows** / **macOS** / **Linux**
- （可选）**Python 3.9+** — 用于 GSVI TTS 服务
- （可选）**LLM API Key** — 用于 AI 活动分析 + 自由发言

### 1. 克隆仓库

```bash
git clone https://github.com/yezaixing/claude-pet.git
cd claude-pet
```

### 2. 安装依赖

```bash
npm install
```

### 3. 启动开发模式

```bash
npm run dev
```

这将同时启动：
- Vite 开发服务器（渲染进程，端口 5173）
- Electron 主进程

宠物会出现在桌面右下角。

### 4. 打开管理面板

右键宠物 → **打开管理面板**，或直接运行管理窗口。

在管理面板中你可以：
- 查看宠物当前状态、活动检测结果
- 配置 LLM API（用于智能活动分析 + 自由发言）
- 配置 GSVI TTS（语音合成）
- 调整主动对话频率、免打扰时段等

## ⚙️ 配置说明

### LLM 配置（可选但推荐）

在管理面板 → **AI 大脑** 标签中配置：

| 字段 | 说明 |
|------|------|
| API URL | LLM API 地址，默认 DeepSeek `https://api.deepseek.com` |
| API Key | 你的 API 密钥 |
| Model | 模型名称，如 `deepseek-chat` |
| System Prompt | 自定义系统提示词 |

配置 LLM 后，活动感知和自由发言将使用 AI 动态生成内容，否则使用模板兜底。

### GSVI TTS 配置（可选）

在管理面板 → **后端** 标签中：

1. 填写 **GSVI 路径**（GPT-SoVITS-Inference 项目的本地路径）
2. 点击 **启动 GSVI** 按钮
3. 点击 **刷新** 获取角色列表，选择角色和情感
4. 在 TTS 设置中 **启用** 语音合成

GSVI 需要预先部署本地服务，参考 [GPT-SoVITS-Inference](https://github.com/RVC-Boss/GPT-SoVITS)。

### 主动对话设置

| 设置 | 默认值 | 说明 |
|------|--------|------|
| 主动搭话间隔 | 15 分钟 | 规则触发的对话最小间隔 |
| LLM 自由发言间隔 | 0（关闭） | LLM 自主决策发言频率，设为正数启用 |
| 气泡自动消失 | 20 秒 | 聊天气泡自动隐藏时间 |
| 频率档位 | 中 | 低/中/高，影响冷却时间 |
| 免打扰时段 | 无 | 设置静默时段，期间不主动说话 |

## 🧩 架构设计

```
┌─────────────────────────────────────────────┐
│              Electron 主进程                 │
│  ┌───────────┐  ┌──────────────┐           │
│  │ System    │  │ Platform     │           │
│  │ Listener  │  │ Adapter      │           │
│  │ (轮询窗口) │  │ (active-win) │           │
│  └─────┬─────┘  └──────┬───────┘           │
│        │               │                    │
│  ┌─────┴───────────────┴───────┐           │
│  │        Shared Engine        │           │
│  │  UserStateEngine            │           │
│  │  InteractionDecider         │           │
│  │  DialogueManager            │           │
│  │  ActivityAnalyzer (LLM)     │           │
│  └─────────────┬───────────────┘           │
│                │ IPC                        │
├────────────────┼────────────────────────────┤
│    Electron 渲染进程 (React)                │
│  ┌─────────────┴───────────────┐           │
│  │  PetAvatar + ChatBubble     │           │
│  │  ManagementPanel            │           │
│  └─────────────────────────────┘           │
└─────────────────────────────────────────────┘
```

`shared/` 目录下的所有代码零 Electron 依赖，可整体移植到 React Native 移动端。

## 📝 移动端移植指南

1. 新建 `mobile/` 目录，创建 React Native 项目
2. 实现 `RNPlatformAdapter implements PlatformAdapter`（调用手机 UsageStatsManager / AccessibilityService 替代 active-win）
3. 将 `shared/` 整体复制到 mobile 项目中
4. 实现 React Native 版的 PetAvatar + ChatBubble 组件
5. TTS 使用手机系统自带语音引擎

## 📄 许可

MIT
