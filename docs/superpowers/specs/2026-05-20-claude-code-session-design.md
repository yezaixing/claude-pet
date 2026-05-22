# Claude Code 会话驱动桌宠 — 设计文档

## 概述

桌面宠物通过读取 Claude Code 的本地日志文件（session metadata + JSONL transcript）感知 Claude Code 会话状态，驱动动画、显示实时状态面板、通知任务完成。同时在管理面板新增「对话」tab，用户可直接与 LLM 对话。

## 核心规则：Claude Code 优先

- **检测到活跃 Claude Code 会话** → 桌宠动画由 Claude Code 会话状态驱动，暂停活动监测和自由发言
- **无 Claude Code 运行** → 回退到原有的活动监测模式（AppName + WindowTitle → LLM 活动分析 + 主动对话 + 自由发言）
- 用户在 MiniClaudePanel 点「退出」→ 即使 Claude Code 仍运行，也回退到活动监测模式。右键菜单可随时重连

## 动画状态映射

| 桌宠动画 | 触发条件 | 数据来源 |
|----------|----------|----------|
| sleep | 无活跃 Claude Code 会话 | sessions/ 目录为空或全部超时 |
| idle | Claude 等待用户输入 | session status = "idle" |
| thinking | Claude 开始思考 | JSONL assistant content[].type = "thinking" |
| typing | Claude 输出文本 | JSONL assistant content[].type = "text" |
| working | Claude 调用工具 | stop_reason = "tool_use" 或 content[].type = "tool_use" |
| subagents | 派发子代理 | tool_use name = "Agent"，input.subagent_type 存在 |
| success | 任务完成 | status busy→idle 且最后非 error，持续 3 秒后触发系统通知 |
| error | 工具失败/错误消息 | tool_result 含 error 或消息含 error type，桌宠冒烟特效 |

## 数据源与轮询策略

### Session 元数据 (`~/.claude/sessions/{pid}.json`)
```json
{ "pid": 25116, "sessionId": "e22c5005-...", "cwd": "D:\\desktop_pet",
  "status": "busy", "name": "activity-aware-llm-dialogue", "startedAt": ..., "updatedAt": ... }
```
- 轮询间隔：每 2 秒
- 检测：Claude Code 启动 / 退出 / status 变化

### Session 事件流 (`~/.claude/projects/{project-slug}/{sessionId}.jsonl`)
每行一个 JSON 事件，类型包括：`user`、`assistant`（content 含 thinking/text/tool_use blocks）、`attachment`、`last-prompt` 等。
- 轮询间隔：每 500ms（仅当 status = "busy"）
- 增量读取：记录上次读取位置，只 tail 新增行

## 新增模块

### ClaudeWatcher (`main/ClaudeWatcher.ts`)
- 轮询 `~/.claude/sessions/` 目录
- 维护活跃会话列表（检测进程存活）
- 通知 SessionStateEngine 处理新会话 / 会话退出
- 通过 `companion:active-sessions` IPC 推送终端列表

### SessionStateEngine (`shared/brain/SessionStateEngine.ts`)
- 接收 ClaudeWatcher 传入的 sessionId + cwd
- tail 对应 JSONL 文件，增量解析事件
- 推断当前状态（thinking/typing/working/error/success）
- 提取最近消息文本用于 MiniClaudePanel 显示
- 通过 `companion:session-update` IPC 推送状态

## UI 组件

### MiniClaudePanel (`renderer/components/MiniClaudePanel.tsx`)
桌宠下方的常驻小面板，仿聊天气泡风格：
- **头部**：绿色状态灯 + 项目名 + 两个按钮
- **消息区**：实时显示 Claude 当前在做什么（思考内容 / 工具调用摘要）
- **底部状态**：当前状态 + 工具调用次数 + 子代理数量
- **「终端」按钮**：IPC → main → 按 PID 查找窗口 → 提到最前
- **「退出」按钮**：关闭面板，退出会话模式，回退到活动监测
- 多终端时先弹出选择列表（按项目名 + PID 区分）

### 对话 Tab（ManagementPanel 中新增）
四个 tab：**状态 · 外观 · 对话 · 设置**

对话功能：
- 用户与 LLM 的聊天界面（复用设置中的 LLM 配置）
- 对话历史存 store，关闭面板不丢失
- 自动带入当前用户活动上下文
- 流式输出 LLM 回复
- 提供清空对话按钮

## 右键菜单

在原「管理面板」「退出 Companion」之间增加「Claude Code 会话」：
- 点击 → 连接当前活跃的 Claude Code 终端 → 显示 MiniClaudePanel
- 多终端时弹出选择列表
- 已在会话模式中时，点击可切换终端

## Store 新增字段

| 字段 | 类型 | 说明 |
|------|------|------|
| sessionMode | boolean | 是否处于 Claude Code 会话模式 |
| sessionState | SessionState | 当前会话状态（状态+消息+事件流） |
| chatMessages | ChatMessage[] | 对话 Tab 的 LLM 对话历史 |
| showClaudePanel | boolean | MiniClaudePanel 是否可见 |
| activeSessions | SessionInfo[] | 检测到的所有活跃会话列表 |
| selectedSessionPid | number \| null | 用户选择连接的会话 PID |

## IPC 通道

| 通道 | 方向 | 用途 |
|------|------|------|
| companion:session-update | main → renderer | 推送 Claude Code 会话状态 + 事件流 |
| companion:active-sessions | main → renderer | 推送活跃终端列表 |
| companion:focus-terminal | renderer → main | 请求终端窗口提到最前 |
| companion:close-session-view | renderer → main | 退出会话模式 |
| companion:chat-send | renderer → main | 对话 Tab 发消息 |
| companion:chat-response | main → renderer | LLM 回复流式推送 |

## 涉及文件

| 文件 | 改动类型 |
|------|----------|
| `main/ClaudeWatcher.ts` | **新增** |
| `shared/brain/SessionStateEngine.ts` | **新增** |
| `renderer/components/MiniClaudePanel.tsx` | **新增** |
| `main/index.ts` | 修改 — 集成 ClaudeWatcher + 新 IPC + 右键菜单 |
| `main/preload.ts` | 修改 — 暴露新 IPC 通道 |
| `renderer/store.ts` | 修改 — 新增 session + chat state |
| `renderer/global.d.ts` | 修改 — 新增 API 类型声明 |
| `renderer/App.tsx` | 修改 — MiniClaudePanel + session IPC 监听 |
| `renderer/components/ManagementPanel.tsx` | 修改 — 新增「对话」tab，重命名「设置」 |
| `shared/config/PetConfig.ts` | 可能修改 — chat 相关配置 |
