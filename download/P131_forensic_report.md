# PHASE 131 — HighRiskPay Visa Checkout 取证调查 + Vercel 生产错误审计 — 最终报告

**日期**: 2026-12-08 · **生产**: https://inspiretrade.site · **部署 commit**: `81b5624` (GitHub main, Vercel Production 已验证)

---

## PART A — HighRiskPay 取证调查

### 裁决：**B**（卡收单在产品中存在，但需要 provider 侧激活/审批；当前账户/产品的实际状态为 **C**：仅加密 USDT-TRON 结算结账）。**不是 A**（不可立即激活）；**不是纯 D**（关键事实已取证确认，仅剩 portal 内部配置无法从外部读取）。

### 为什么用户看到 TRC20 而不是卡结账（完整证据链）

1. **官方公开演示收银台实查**（`https://highriskpay.top/checkout`，提交了一张真实演示发票：金额 10 USD，**未输入任何卡数据、无真实交易**）。发票创建成功后页面渲染：
   - `You pay: $12.1606 USD by card`
   - `Merchant receives: 12.1606 USDT · tron`
   - `Deposit address: THYzWrBBZbph2cfR64KDg2akvJGLAMzQL6`（Tron 地址）
   - `Status: awaiting_payment`
   - 嵌入式卡支付 iframe
2. **卡界面 = Transak on-ramp iframe**，其 URL 为：
   `https://global-stg.transak.com/?apiKey=&productsAvailed=BUY&walletAddress=THY…&disableWalletAddressForm=true&network=tron&cryptoCurrencyCode=USDT&partnerOrderId=dae289e2-148e-457b-a25b-c83947951154&cryptoAmount=12.1606&fiatCurrency=USD`
   - **`apiKey=` 为空**；
   - 主机为 **staging**（global-stg.transak.com）；
   - 浏览器实测该请求 **HTTP 403**（"refused to connect"）→ **卡组件完全无法加载**。
3. 页面自述（逐字）：*"Staging Transak uses testnets and won't fund a mainnet address — a live test needs production Transak + a real card."*
4. **卡 iframe 失效后，页面剩下的唯一可操作支付指令就是 USDT-TRON 存款地址** —— 这正是 InspireTrade 用户看到的内容。该地址是发票的链上存款目的地（官方 how-it-works：*"the on-chain deposit address generated for that order"*——按单生成，on-ramp 将卡转换的 USDT 送入该地址；引擎检测到入账后结算到商户钱包）。用户将其理解为"商户配置的 TRC20 钱包"与其 TRC20 结算配置一致（Tron 结算链），但技术上它是发票存款地址/结算链的呈现，不是卡收单失败的原因——**卡收单失败的原因是 provider 侧 Transak staging + 空 apiKey**。
5. **不存在任何商户侧或 API 侧参数可以强制卡结账**：官方 SDK `@highriskpay/sdk 0.1.0` 全部源码核实——资源仅 `invoices.create / invoices.get / invoices.refund`；`InvoiceCreate` 字段为 amount/priceCurrency/description/mode('live'|'test')/ttlSeconds/acceptedAssets/settlement/buyer/metadata/successUrl/cancelUrl——**无支付方式/卡参数**。Webhook 合同（`90to-signature`、仅 `invoice.paid` 入账）不受影响。

### Visa/Mastercard 宣称 vs 实际

- 营销页/SDK 文档提到 Visa/Mastercard 描述的是**设计意图**（"Customers pay by card; you receive crypto"），且全部带条件限定：
  - *"We pick the best on-ramp per buyer geo, KYC tier and ticket size"*（按买家地区/KYC/票额路由）
  - *"Availability and approval depend on your jurisdiction and business type"*（按辖区与业务类型逐户审批）
  - AUP §3：*"Card and on-ramp providers maintain their own prohibited-business lists… we route to available providers but cannot guarantee acceptance of every category"*
- **Launch（$0/mo）**：官方确认包含 "REST API & signed webhooks"、"Hosted checkout & payment links"。公开文档**没有**把卡收单表述为计划门控——卡的实际可用性取决于 provider 侧 Transak 生产配置与 on-ramp 审批（当前未激活）。

### 乌兹别克斯坦与 prop-firm 采购（事实 vs 未知）

- **已确认事实**：AML/条款页无任何国家黑名单（仅 OFAC/UN/EU/UK 制裁筛查）；AUP 禁止清单**不含** prop firms/funded-trader；"Forex & Trading" 是站点主动营销的行业（`/industries/forex`）；AUP §1 要求金融服务业自行持牌（按辖区）。
- **未知（需 provider 确认）**：乌兹别克斯坦发行的 Visa/MC 卡能否通过 Transak on-ramp 的买家 KYC；具体 on-ramp provider 对 prop-firm 业务类别的自定接受清单；商户 KYB（"No-KYB account" 营销与政策文本 "may collect and verify business… information" 并存）。

### 当前实现是否需要更改

- **Phase 130 集成代码本身完全符合已验证合同，无需回退或改造**（创建请求/响应、webhook 验签、仅 `invoice.paid` 入账、幂等、金额/币种守卫全部保持）。
- 本相位已交付的必要更改 = **诚实化标注**（任务 §"Do not label a crypto-only TRC20 checkout as Visa/Mastercard support"）：
  - 存款方法卡：`Visa / Mastercard` → **`HighRiskPay`**（×4 语言）；按钮 → "Continue to payment"；
  - 披露文案（×4 语言）：*"HighRiskPay checkout: the provider attempts a card payment through its on-ramp partner; when card processing is unavailable the checkout shows a USDT (TRON) deposit address instead. The balance is credited only after the provider's verified payment confirmation — never by a redirect."*
  - 503 门消息不再声称卡支付；admin 紧急开关标签同步。
- 未添加任何假卡按钮；未改动 402pay/Rampex/手动/加密通道。

### 启用卡支付所需的下一步（指向 provider/商户）

1. **联系 HighRiskPay 支持/portal**：要求为账户启用**生产 Transak on-ramp**（当前引擎嵌的是 staging + 空 apiKey——这是 provider 侧配置缺陷），并确认该商户账号的卡/on-ramp 审批状态（"Availability and approval depend on your jurisdiction and business type"）。
2. 确认 dashboard 的 TRC20 钱包是**结算收款目的地**而非付款人指令（与官方 bring-your-own-wallet 语义一致）。
3. 书面确认：乌兹别克斯坦商户/买家卡与 prop-firm 业务类别是否被 on-ramp 接受。
4. 激活后验证路径：先 `mode:"test"` 发票点击 hostedUrl 确认卡组件加载 → 再一笔小额真实授权交易 → 才能把 UI 标注恢复为卡支持。

---

## PART B — Vercel 生产错误审计

**方法限制（如实说明）**：沙盒无 Vercel CLI/凭据，无法直接拉取 deployment/runtime 日志。审计 = 对生产全部 API 路由的实态探针 + 无头 Chromium 客户端运行时检查 + 源码/构建分析。

### 检查结果（全部实态验证）

| 检查项 | 结果 |
|---|---|
| `/api/health` | **200** `{"status":"ok","version":"trading-1","functions":12}` — 12 函数上限保持 |
| wallet 全部 11 个 action（checkout/rampex/highriskpay/order/withdraw/deposit/webhooks/pay-status） | GET=405、无凭据 POST=401、webhook 无签名=401 — **全部门正确，零 500、零超时** |
| `highriskpay-webhook`（无签名） | 401 BAD_SIGNATURE（非 503）→ `HIGHRISK_PAY_API_KEY`+`HIGHRISK_PAY_WEBHOOK_SECRET` **按名存在**且验签门生效（未打印任何值） |
| market/admin/whop/referral/news/quotes/rewards/cases/trading/alerts-cron/push | 全部符合设计门（401/405/200），无 500 |
| `trading?action=health` 400 | **非错误**：health 由 `/api/health` rewrite → trading 默认 action 提供（200 实证）；直查未知 action 返回 400 属分发器语义 |
| 客户端 `/` 与 `/wallet`（无头 Chromium） | **零 console 错误、零页面错误、零 hydration 错误**；唯一失败请求为 provider 侧 Transak 403（发生在 highriskpay.top 页面）+ 第三方统计噪声（GA/Yandex/CF RUM） |
| 环境变量（按名） | `HIGHRISK_PAY_*` 存在（401≠503 实证）；PAY402/RAMPEX 通道行为与部署前一致（401 门不变） |
| 构建日志 | 唯一警告为既有 chunk-size advisory（信息性）；Vercel build 不运行测试套件 |

### 错误分类

- **新回归：0 个。** 全路由探针与客户端运行时均无本相位或 P130 引入的故障。
- **既有（不属生产错误）**：P118/P124/P128 3D 场景**测试失败**——已在干净 HEAD `974fbd8` 复现（P130 曾验证）；进一步取证：`bg3d-kit/bg3d-scenes` 仅使用 `import type * as THREE_NS from "three"`（类型导入，构建期擦除）且**该模块未被任何页面/组件引用（休眠代码）**、`three` 甚至不在依赖中 → 对生产零影响，纯属沙盒测试/类型噪声。按"不改无关功能"未动。
- **Provider 侧（无法由我们修复）**：Transak staging + 空 apiKey（见 Part A）——它不是我们代码的错误，也不在我们的生产栈中。

### 结论

生产健康；无可安全归因于本仓库的新错误；无需为掩盖错误而做的任何"修复"（也未添加空 catch/假成功）。

---

## PART C — 工程记录

**文件变更**（commit `81b5624`）：
- `client/src/lib/language-context.tsx` — HRP 四键 ×4 语言诚实化（payWithHrp/payWithHrpBtn/hrpNote/adminHrpEmergencyOff）
- `client/src/pages/WalletPage.tsx` — chip 注释与披露文案区更新（逻辑不变）
- `client/src/components/admin/PlatformAdmin.tsx` — HRP 开关注释更新（逻辑不变）
- `api/_src/wallet/orders.ts` — 503 门消息诚实化 + 注释（结算逻辑**零变更**）
- `api/_src/wallet/index.ts` — 注释（分发逻辑零变更）
- `api/_src/wallet/highriskpay-core.ts` — P131 取证附录写入合同头（代码零变更）
- `api/wallet.js` — build:api 重建产物
- `tests/p113-rampex.test.ts` — §26.1/§26.3 pin 更新至当前源码（spread 保存 + HRP 开关持久化）
- `tests/p130-highriskpay.test.ts` — 新增 §16 诚实标注 pin
- `scripts/p131_relabel.py` — 补丁脚本（留档）

**测试**：支付相关 3 套件 **86/86 全过**（含新 §16）；全套件仅剩既有 P118/P124/P128 场景失败（干净 HEAD 复现，休眠代码）。
**TypeScript**：`tsc --noEmit` 除既有 bg3d 类型噪声外 **0 错误**。
**构建**：`build:api` ✓、`vite build` ✓。
**Git**：`f93e250..81b5624` 已推送 GitHub main（先 rebase 确认无分叉）。
**部署**：Vercel Production 自动部署后实测——`/api/health` 200（12 函数）；`highriskpay-webhook` 无签名→401（env+验签门完好）；客户端 bundle 已含 "USDT (TRON) deposit address" 诚实披露，且**不存在** `payWithHrp: "Visa` 字样（假卡标注已从生产移除；语言对象同体发货，label 随 lazy chunk 加载）。
**既有支付方式保全确认**：402pay、Rampex、手动、钱包通道代码路径零改动（p113 §26 回归 pin 全绿 + 生产探针行为一致）。

### 遗留事项（不在本仓库可解）

1. Provider 侧：生产 Transak apiKey + on-ramp 审批（卡支付唯一实际阻塞点）。
2. 商户 portal：webhook URL 配置 `https://inspiretrade.site/api/wallet?action=highriskpay-webhook`（P130 报告已列）与 payout 配置核实。
3. Vercel runtime 日志如需逐条核对：需以 owner 身份在 Vercel dashboard/CLI 查看（沙盒无凭据）——本报告以实态探针代替。
