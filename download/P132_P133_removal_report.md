# PHASE 132 + 133 — HighRiskPay 完全移除 & 10 个 3D 背景移除 — 最终报告

**日期**: 2026-12-08 · **部署 commit**: `dfeccc1`（`16ad5e3` P132 → `72027ea` P133 → `dfeccc1` Frames）· GitHub main ✓ · Vercel Production 已验证 ✓

---

## PHASE 132 — HighRiskPay 完全移除（removal-only）

### 移除清单（全部 HighRiskPay 专属代码）

| 文件 | 处置 |
|---|---|
| `api/_src/wallet/highriskpay-core.ts` | **删除**（合同核心：配置读取、`90to-signature` 验签、invoice 构建/解析、结算判定） |
| `api/_src/wallet/highriskpay.ts` | **删除**（thin adapter：createInvoice/fetchInvoice） |
| `api/_src/wallet/index.ts` | 移除 `highriskpay-checkout` / `highriskpay-webhook` 分发分支、`handleHighRiskPayWebhook`（RAW body 验签 + `highriskpayEvents` 去重）、全部 HRP import 与头注释 |
| `api/_src/wallet/orders.ts` | 移除整段 P130 rail（gate/`createDepositHighRiskPayCheckout`/`settleHighRiskPayEvent`/`hrpRefs` 反查索引写入）；`paymentProvidersInfo` 撤下 `highriskPay`/`highriskPayEmergencyOff` 布尔位 |
| `api/wallet.js` + `api/admin.js` | `build:api` 重建，产物 **0 处** highriskpay 匹配 |
| `shared/roles.ts` | `payments` 设置回归 `rampexEmergencyOff` 单开关（类型/默认值/消毒器三处） |
| `client/src/lib/platform-api.ts` | 客户端设置类型同步 |
| `client/src/pages/WalletPage.tsx` | 第三个 provider chip、`hrpOn` 状态、`highriskpay-checkout` 请求分支、按钮接线、披露文案、网格列数逻辑、`Landmark` 图标 import 全部移除；`payProvider` 回归 `"pay402" \| "rampex"` |
| `client/src/components/admin/PlatformAdmin.tsx` | HRP 紧急开关 checkbox 移除 |
| `client/src/lib/language-context.tsx` | 16 行 HRP 翻译移除（payWithHrp/payWithHrpBtn/hrpNote/adminHrpEmergencyOff ×4 语言） |
| `tests/p130-highriskpay.test.ts` | **删除** |
| `tests/p113-rampex.test.ts` | §26.1/§26.3/§26.4 pin 更新为**断言 HRP 缺席**（生产码零引用 + 翻译零残留） |
| `scripts/p131_relabel.py` | 删除（HRP 专属）；新增留档 `scripts/p132_remove_hrp.py` |

**残留审计**：`api/_src` + `client/src` + `shared` 对 6 个关键词（HighRiskPay/highriskpay/HIGHRISK_PAY/hrpRefs/90to-signature/settleHighRiskPayEvent）**零匹配**；`dist/` 全部 75 个 chunk + index.html **零 HRP 字符串**。

### 保留确认（逐项）

- **402pay**：`pay-webhook` 生产实测 401（验签门完好）；`checkout` 405/401 门不变；`pay402Configured()` 提供者位保留
- **Rampex**：`rampex-webhook` 401、`rampex-checkout` 405/401、`rampexEmergencyOff` 开关全链路保留（p113 §26 全绿）
- **手动/加密存款、钱包余额、交易历史**：零改动；**历史 HRP 支付行原样保留**（未批量删除任何记录）
- **VIP + prop challenge 购买**、Whop、admin 其余功能：未触碰（diff 审查仅含上表文件）

### 数据与安全（Part C）

- HRP 专属 RTDB 节点 `hrpRefs/*`、`highriskpayEvents/*`、`highriskpayUnmatched/*` 随代码移除后成为**惰性孤儿数据**——无任何代码再读写；未做批量删除（不触碰客户数据），可择期手动清理
- 共享索引 `payRefs`/`paymentIndex`/`payments`（多 provider 共用）完整保留
- **Vercel 环境变量**（沙盒无 vercel CLI，无法安全操作）：`HIGHRISK_PAY_API_KEY`、`HIGHRISK_PAY_WEBHOOK_SECRET` 已无任何代码引用，**本次部署验证通过后可在 Vercel dashboard 手动删除**（可选清理项，不影响运行）

## PHASE 133 — 移除 10 个 3D 交易背景

### 关键事实（取证结论）

P127/P128 的 10 个 3D 场景（Bull vs Bear、Trading Universe、Golden Empire、Bitcoin Dimension、Wall Street 3D、Neon Market、Liquid Chrome、Cyberpunk Trader、Diamond Vault、Cosmic Finance）**从未接入选择器 UI**——是休眠库代码（`bg3d-kit.ts` 762 行 + `bg3d-scenes.ts` + 孤儿测试 pin）。**线上选择器一直是 P125 的 10 个 canvas 稳定场景**（Cosmic Nebula 默认）——即"127 前稳定状态"无需恢复，只需删除死代码并对齐测试。

### 移除与对齐

| 项 | 处置 |
|---|---|
| `client/src/lib/bg3d-kit.ts` + `bg3d-scenes.ts` | **删除**（10 个 3D 场景的全部 shader/geometry/动画循环实现） |
| three.js 依赖/加载 | 客户端源码**零** three/WebGL 引用（原实现仅 type-only import，构建期擦除，从未进 shipped graph——GPU 开销本就为零，现在彻底消失） |
| 选择器 | **未改**（已是稳定 10 canvas 场景）；`normalizeAnimatedBgId` 兜底确认存在——任何失效 id（含 3D id）归一到 Cosmic Nebula，**永不舍弃用户偏好/白屏** |
| 缩略图/预览组件/翻译 | 3D 场景本就无对应 UI/翻译，无需删除 |
| `tests/p128-backgrounds3d.test.ts` | 重写为 **P133 移除 pin**（文件已删、无 three import、选择器保持 10 场景 + 默认 + 兜底） |
| `tests/p124-*` 两文件 | 过时 pin（15 场景）对齐到当前出货的 10 场景库；§5 pin 更新为更强的归一化委托断言 |
| 保留 | P125 全部 10 个 canvas 场景、自定义/上传/视频背景、VIP 背景与访问规则（零改动） |

**dist 审计**：全部 10 个 3D 名称 + `bg3d` + `SCENE_BUILDERS` **零匹配**（唯一 "Liquid Chrome" 命中 = 保留的 P125 **canvas** 场景同名条目，非 3D）。

## Frames 选择器修复（用户请求："卡片小一点"）

截图问题：目录卡铭牌（TRADER OF THE MONTH/YEAR、EQUIPPED/EXCLUSIVE）比卡片宽、压到邻卡。修复（`FramesSection.tsx`）：
1. 目录卡启用 P122 已有的 **`compact` 铭牌**（8px + 紧 tracking + `max-w-[min(100%,150px)]` 截断——正是当年为 ~150px 小卡设计的防重叠方案）
2. 网格限宽 `mx-auto max-w-[640px]`（4 列卡宽 ~150px，按用户要求"小一点"）；预览主卡保留全尺寸铭牌
`p75-frames` 测试通过；不涉及其它 UI。

## 验证与部署（Part D/E）

| 项 | 结果 |
|---|---|
| 完整测试套件 | **1075/1076 通过**——唯一失败 = 既有 P118 §2c（car JPEG/profile backgrounds pin，本相位范围外，未动） |
| 支付专项（p113/wallet/p133/p124/p75） | **88/88 全绿** |
| TypeScript | 0 错误 |
| 构建 | `build:api` ✓（bundle 0 HRP 匹配）、`vite build` ✓（15.55s） |
| 函数数 | `/api/health` → `{"status":"ok","functions":12}`（12 上限保持） |
| 生产路由 | `highriskpay-checkout`/`highriskpay-webhook` → **400 BAD_ACTION**（路由已消失）；`pay-webhook` 401、`rampex-webhook` 401、`checkout`/`rampex-checkout`/`pay-status` 405/401 — 既有 provider 门控与部署前完全一致 |
| 客户端 | 主页无头浏览器 0 console 错误；75 chunk 零 HRP 字符串；frames 修复已上线（`max-w-[640px]` + compact 在主 chunk 中确认） |
| Git | `81b5624..dfeccc1` 推送 main ✓（3 commits，diff 审查无无关改动） |
| Vercel Production | 自动部署完成，deployed commit = `dfeccc1`（health 实测） |

## 剩余手动清理（可选）

1. Vercel dashboard 删除环境变量 `HIGHRISK_PAY_API_KEY`、`HIGHRISK_PAY_WEBHOOK_SECRET`（代码已零引用；删除后即使有人误设也无门可入——路由已不存在）
2. RTDB 手动清理孤儿节点（不影响任何功能）：`hrpRefs/*`、`highriskpayEvents/*`、`highriskpayUnmatched/*`
3. 历史 `payments` 中的 HRP 行**保留**（客户付款记录，按要求不删）

**最终状态**：InspireTrade 已无任何活跃 HighRiskPay 集成或客户可见 HRP 支付选项；支付架构稳定、无新 provider、无无关重构。
