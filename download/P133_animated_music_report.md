# PHASE 133（owner 更正版）+ 音乐修复 — 最终报告

**日期**: 2026-12-09 · **部署 commit**: `ab9a754`（`98272f4` Animated 移除 → `ab9a754` 音乐修复）· 另含 `1844921`（P132 遗漏的 7 个 API bundle 补提交）· GitHub main ✓ · Vercel Production 已实测 ✓

---

## 重要更正

上一轮移除的是**从未上线的 3D 库**（bg3d，死代码）。本轮按 owner 指正移除真正的目标：**选择器中 "Animated" 类别（Intensity 滑块 + 10 个 canvas 场景）**。

## PART A/B — 10 个 Animated 背景完整移除

| 项 | 处置 |
|---|---|
| `client/src/lib/animated-backgrounds.ts` | **删除**（Cosmic Nebula, Electric Aurora, Cyber Grid, Liquid Chrome, Deep Ocean, Golden Storm, Plasma Flow, Solar Flare, Holographic Wave, Dark Matter 全部实现） |
| `client/src/components/terminal/chart/AnimatedBg.tsx` | **删除**（canvas 渲染器 + 实时缩略图组件） |
| ChartToolbar | **Animated 区块整体移除**（"Animated" 标题 + Intensity 滑块 + 10 场景列表 + `animIntensityDraft` 状态 + 读写函数）；残留引用零 |
| PriceChart | anim 渲染分支移除；`normalizeChartBg` 现将任何遗留 `anim:*` 偏好映射为 `video:rain`（**永不白屏**）；视频循环层与 P92 天气层未动 |
| dialogs (ChartSettings) | `animIntensity` 字段与默认值移除；`bgOpacity` 仍是视频/图片透明度控制 |
| 残留审计 | `client/src` 与全部 75 个 dist chunk：`ANIMATED_BGS`/`AnimatedBgThumb`/`normalizeAnimatedBgId`/`animIntensity`/场景 id **零匹配** |

**保留并实测**（Part B 要求逐项）：
- 选择器稳定集 = **None + Rain + Snow + Knight 视频循环**（线上 TerminalPage chunk 实测 `video:rain`/`video:knight`/`Custom image…` 都在）+ VIP 自定义上传 + bgOpacity
- 自定义/上传背景、视频背景、VIP 门控（"Chart backgrounds are part of Premium"）——零改动
- **用户偏好迁移**：保存过 `anim:*` 的用户自动落到 Rain（工具栏读取与图表加载两处归一化），设置不被重置、不白屏
- 资产实测：`/videos/rain.mp4`、`/videos/knight.mp4` → **206**（正常流式服务）

## PART C — 性能清理

- 移除的是常驻 rAF 动画循环（选中场景每帧重绘 canvas）：关闭该背景后图表背景层的 CPU/GPU 消耗归零（视频背景仍按需运行，属既有功能）
- three.js/无新增依赖本就不在 shipped graph；本轮无依赖变更，`bun.lock` 未动

## P133-MUSIC — 卡顿与自停修复（`ab9a754`）

**症状**：好网络也像差网络一样断续；有时自己停。**根因**：① Audius 音频流绑定单一 discovery 节点——慢节点=无限 rebuffer；② P128b 恢复阶梯（nudge→同源恢复×2→自动停）在慢源上耗尽=“自己停”。

| 修复 | 说明 |
|---|---|
| `Track.altUrls` 多节点 | Audius 行现携带同一曲目在**其余 3 个 discovery 主机**的流 URL |
| 恢复时主机轮换 | `hardRecover` 先查 blob 缓存（命中=本地瞬间续播），否则**轮换到下一个主机**，不再重复请求卡住的同一路径 |
| `fetchTrackBlob` 立即预取 | 取代 15 秒延迟预热：整曲立刻后台下载进会话 blob 缓存；下载完成且网络源已发生过 rebuffer（或前置缓冲 <90s）时，**在当前进度无缝热切换到本地 blob**——余下整曲零网络卡顿；健康快速流（缓冲 ≥90s 且无卡顿）绝不打扰 |
| 阶梯加深 | 同轨恢复 2 次 → **3 次**，之后才是用户可控的诚实停止 |

**契约保持**（p128b/p122 全部 pin 通过）：暂停后不自动播放、watchdog 永不换歌、`ended` 去重、m3u8 不记忆、30 秒预览永远明确标识。

## PART D/E — 验证与部署

| 项 | 结果 |
|---|---|
| 完整测试套件 | **1064/1065** — 唯一失败 = 既有 P118 §2c（car JPEG pin，范围外，未动） |
| 目标套件 | p125(移除pin)/p128-3d/p122/p128-music/p128-playback/p75-frames = **35/35** |
| TypeScript | 0 错误（修复了脚本幂等重放造成的重复声明后复核） |
| 构建 | `vite build` ✓ 15.47s；API 源码本轮未动，无需重建 |
| Git | `dfeccc1..ab9a754` 推送 main ✓（3 commits：P132 bundle 补交 / Animated 移除 / 音乐修复） |
| 生产 | `/api/health` **200**, `functions:12`；主页浏览器 0 console 错误；线上主 chunk 零 anim/HRP 字符串；TerminalPage chunk 视频选择器完整 |

## 残余事项

- P118 §2c 既有失败（car JPEG/profile backgrounds pin）仍为范围外遗留，与之前的相位一致
- 上一轮报告中 Vercel 环境变量（`HIGHRISK_PAY_*`）与 RTDB 孤儿节点的手动清理建议不变

**最终状态**：选择器 = None / Rain / Snow / Knight / 自定义上传（VIP），Animated 类别与 Intensity 滑块已完全消失；音乐播放器具备多节点容错 + 本地 blob 续播，卡顿与自停的两条根因均已消除。
