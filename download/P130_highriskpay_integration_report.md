# PHASE 130 — HighRiskPay Visa/Mastercard 存款通道集成 — 最终报告

**状态：已实现、已测试、已部署上线。** 基于官方 `@highriskpay/sdk 0.1.0`（机器可读权威合同）+ 官方文档页核实合同后，按 Rampex 架构完成了完整集成；生产已验证：既有支付方式全部保留、新通道验签门生效、Vercel env 已配置。

---

## 1. 官方文档来源（全部真实抓取核实）

| 来源 | 用途 |
|---|---|
| `https://highriskpay.top/downloads/highriskpay-sdk-0.1.0.tgz` → `dist/index.js` + `dist/index.d.ts` + `README.md` | **权威合同**（官方 SDK，"same surface every plugin uses"）：base URL、端点、请求/响应 schema、验签算法、事件名 |
| `https://highriskpay.top/integrations/rest-api` | REST 指南：Bearer `hrp_live_`、`POST /api/v1/invoices`、事件序列 `invoice.confirmed → paid → settled`、header `90to-Signature` |
| `https://highriskpay.top/products/payment-api` | API 产品页：`sk_live_`、"HMAC-SHA256 signatures, dedupe id, exponential-backoff retries"、test mode 存在性 |
| `https://highriskpay.top/pricing` | 计划门控：**Launch（$0/mo，12% all-in 费率）明确包含 "REST API & signed webhooks"** |
| `https://highriskpay.top/products/hosted-checkout` | 卡支持确认："Card, Apple Pay & bank — **Visa, Mastercard**, Apple/Google Pay and SEPA"；3DS 由 on-ramp 处理；买家 KYC 由持牌第三方 on-ramp 执行 |

**冲突解决（以官方代码为准）：**
- Base URL：SDK 唯一默认值 `https://highriskpay.top` + 路径 `/api/v1/…` → 采用；营销页的 `https://api.highriskpay.top/v1/…` 不被任何官方代码使用，弃用（保留 env 覆盖能力）。
- Key 前缀：SDK 对前缀无感知（`Bearer <opaque key>`）→ `hrp_live_…` 与 `sk_live_…` 均接受，代码不校验前缀。

## 2. 精确 API 合同

**认证**：`authorization: Bearer <key>` + `content-type/accept: application/json`（与 SDK 实现逐字一致）。

**创建发票**：`POST https://highriskpay.top/api/v1/invoices`，生产请求体（集成实际发送，全部为 SDK 文档字段，零虚构）：
```json
{
  "amount": "100.00",
  "priceCurrency": "USD",
  "description": "InspireTrade wallet deposit",
  "buyer": { "externalId": "<uid>" },
  "metadata": { "uid": "<uid>", "paymentId": "<paymentId>", "reference": "DEP-…" },
  "successUrl": "https://inspiretrade.site/wallet?payment=success&ref=DEP-…",
  "cancelUrl": "https://inspiretrade.site/wallet?payment=cancelled"
}
```
`amount` 为两位小数**字符串**（SDK 类型）。生产创建**从不发送 `mode`**（SDK README 实时示例即省略 → live）；sandbox 用 `mode:"test"`（"deterministic simulated payments"）。

**响应**（Invoice schema，SDK d.ts 逐字）：
```json
{ "id": "56b95e7f-…", "merchantId": "…", "status": "pending", "mode": "live",
  "amount": "100.00", "merchantAmount": "88.00", "priceCurrency": "USD",
  "hostedUrl": "https://highriskpay.top/checkout/56b95e7f-…", "expiresAt": "…",
  "depositAddresses": [...], "acceptedAssets": [...], "metadata": {...} }
```
`hostedUrl` 即托管收银台；`merchantAmount` = **ABSORB 净额**（费后商户实收），只记录不发明。

**状态查询**：`GET /api/v1/invoices/{id}`（同 Invoice 形状）；退款：`POST /api/v1/invoices/{id}/refund { reason }`（本集成不自动调用）。

## 3. Webhook 合同（验签实现 = SDK 逐字镜像）

- Header：`90to-signature`（SDK README 确切名称）
- 形式：Stripe 风格 `t=<unix秒>,v1=<hex>`；签名内容 = `{t}.{rawBody}`；HMAC-SHA256 + webhook secret，hex 摘要；**±300 秒时间戳容差**；constant-time 比较
- SDK 次要形式：plain-hex（仅对 rawBody 的 HMAC）同样接受
- 信封：`{ id, type, created: number, data }`；事件序列：`invoice.confirmed → invoice.paid → invoice.settled`
- **入账点：仅 `invoice.paid`**（SDK README 官方集成示例 `if (event.type === 'invoice.paid') { mark order paid }`）；`confirmed`/`settled` 仅记录审计不 credit；未知类型一律 pending
- 重试：幂等 dedupe id + 8 次指数退避 → 处理必须（且已）幂等

## 4. ABSORB 金额与费率（已实现行为）

- 客户选 $100 → 发票 `amount:"100.00"` → 客户**恰付 $100**，无任何 InspireTrade markup/附加费（测试 §14 钉死：credit 路径无 1.12 乘数）
- Provider 处理费从商户结算额中扣（Launch 12% all-in 费率 + gas；官方计算器示例：$100 → −$10 费率 −$0.01 gas → 商户实收 $89.99）
- `merchantAmount`（Provider 报告的净额）在 checkout 与结算时**原样记录**到 payment 行（`merchantAmountUsd`），绝不本地推算
- 客户钱包入账 = 发票确认金额（`payment.amountUsd`），金额/币种双重守卫：不符 → `mismatch` 停人工审，永不自动入账

## 5. 文件清单

| 文件 | 变更 |
|---|---|
| `api/_src/wallet/highriskpay-core.ts` | **新增** 纯核心：fail-closed config、`buildInvoiceRequest`、`parseInvoiceResponse`/`parseInvoiceStatus`、`verifyWebhookSignature`（SDK 逐字镜像）、`normalizeWebhookEvent`（仅 invoice.paid→paid）、`decideHighRiskPaySettlement`、key 消毒 |
| `api/_src/wallet/highriskpay.ts` | **新增** thin adapter：`createHighRiskPayInvoice` / `fetchHighRiskPayInvoice` / `highriskPayConfigured`，`fetchImpl` 注入供测试（真实 fetch 永不出现在测试中） |
| `api/_src/wallet/orders.ts` | `createDepositHighRiskPayCheckout`（pending 行 + `payRefs` + `hrpRefs/{invoiceId}` 反查 + supersede + mode 审计）；`settleHighRiskPayEvent`（元数据回显→行交叉核对→反查兜底→未知停放→排他 `settleClaim`→原子入账）；`paymentProvidersInfo` 增加 `highriskPay` |
| `api/_src/wallet/index.ts` | `highriskpay-checkout`（guardUser）+ `highriskpay-webhook`（**raw body 验签先于解析**、401 拒绝、`highriskpayEvents/{eventId}` 去重）；**零新增 serverless 函数**（保持 12/12） |
| `shared/roles.ts` + `client/src/lib/platform-api.ts` | `payments.highriskPayEmergencyOff` 开关（默认 ON，布尔消毒，类型三处同步） |
| `client/src/pages/WalletPage.tsx` | 第三方法卡 "Visa / Mastercard"（violet 强调、`hrpOn` fail-closed UI、精确金额/验签入账披露、按 provider 分流） |
| `client/src/components/admin/PlatformAdmin.tsx` | HRP 紧急开关 checkbox（保存时 spread 保留另一开关值） |
| `client/src/lib/language-context.tsx` | `payWithHrp`/`payWithHrpBtn`/`hrpNote`/`adminHrpEmergencyOff` × en/ru/uz/ar |
| `tests/p130-highriskpay.test.ts` | **新增** 14 测试块（见 §7） |
| `tests/p113-rampex.test.ts` | §26.1/§26.4 pin 更新为三 provider 现实（402pay 仍为初始选择） |
| `api/*.js`（bundle 产物） | `npm run build:api` 重建（roles.ts 内联）并提交 |

## 6. 环境变量

```
HIGHRISK_PAY_API_KEY         # 已在 Vercel 配置（生产探针证实，见 §8）
HIGHRISK_PAY_WEBHOOK_SECRET  # 已在 Vercel 配置
HIGHRISK_PAY_API_URL         # 可选覆盖（默认 https://highriskpay.top，SDK baseUrl 语义）
```
命名与用户已 provision 的 Vercel 变量完全一致，未改契约。密钥只存在于服务端 env：前端 bundle 无任何密钥（grep 验证），测试用假值。

## 7. 测试（85/85 支付相关全过）

`tests/p130-highriskpay.test.ts` 14 块覆盖任务要求的全部场景：
① config fail-closed + 默认 base + env 名钉死 ② 创建请求**逐字段 deepEqual**（无虚构字段）③ 响应防御解析（非 https 拒绝）④ adapter mocked create/状态/拒绝文本/不可达 ⑤ GET 状态枚举（缺失→pending，绝不发明 paid）⑥ **签名：预计算向量 + 篡改体/错密钥/过期/未来时间/缺失头全拒 + 独立 node:crypto 重算交叉验证 + plain-hex 回退** ⑦ 事件归一化（paid/confirmed/settled/unknown，仅 paid 入账）⑧ 结算决策（成功要求排他 claim/金额不符/币种/未知发票/零金额全停放；prop 不在此通道）⑨ 重复+重复通知幂等 ⑩ **前端未授权确认**（结算仅签名 webhook 可达，源码序验签→解析→结算）⑪ 取消（cancelUrl + 无任何取消入账路径）⑫ 过期发票 ⑬ 402pay/Rampex 回归钉死 ⑭ ABSORB 精确金额 + merchantAmount 记录 + 无 12% 乘数 ⑮ key 消毒。
全套件：p124/p128/p118 3D 场景测试为**既有失败**（stash 后在干净 HEAD `b5e4979` 上同样失败，与本相位无关，按"不改无关功能"未动）。`tsc --noEmit` 除既有 `three` 模块错误（bg3d 文件，未触碰）外零错误；`build:api` + `vite build` 成功。

## 8. 部署与生产验证（全部真实执行）

- **Commit**：`8c09d93`（主提交）+ `f93e250`（bundle 补齐），已推送 GitHub main（rebase 于远端 `b5e4979`/`c913588` 之上）。
- **Vercel Production** 已自动部署并验证：
  - `GET /api/health` → `{"status":"ok","functions":12}`（12 函数上限保持，无新增函数）
  - `POST /api/wallet?action=highriskpay-webhook`（无签名）→ **401 BAD_SIGNATURE "Missing HighRiskPay signature header"** —— 路由已上线，且**未返回 503，证明两个 `HIGHRISK_PAY_*` env 已在生产配置**，验签门生效
  - `pay-webhook`/`rampex-webhook` 无签名 → 401（行为与部署前一致，既有通道无回归）
  - 客户端 bundle 中已含 `payWithHrp` / `Visa / Mastercard`（新方法卡已上线）

## 9. Sandbox / 真实卡处理状态（诚实区分）

- **Sandbox 合同已核实**：`mode:"test"`（"deterministic simulated payments"，无需真实卡）——集成代码完全支持（probe/审计均已就位）。
- **未从本沙盒实际运行 sandbox checkout**：密钥值仅存在于 Vercel（按规不读取/不打印凭据），无法在此发起真实 API 调用。**Owner 一条命令即可完成**（输出 hostedUrl 后点击验证卡选项可见）：
  ```bash
  curl -s -X POST https://highriskpay.top/api/v1/invoices \
    -H "authorization: Bearer $HIGHRISK_PAY_API_KEY" -H "content-type: application/json" \
    -d '{"amount":"10.00","priceCurrency":"USD","description":"IT sandbox check","mode":"test"}'
  ```
- **商户 webhook URL 配置（需在 dashboard 完成一次）**：`https://inspiretrade.site/api/wallet?action=highriskpay-webhook`
- **真实 Visa/Mastercard 处理：未验证**——按任务规则，在 provider 成功处理一笔真实授权测试交易（建议先 test mode，再小额 real）之前，不宣称 Visa 支付"已可用"。
- **Payout 配置（任务 §6，从本沙盒无法进入商户面板，仍需面板核实）**：threshold `5000000` 的币种与单位（未假设 USDT）、settlement wallet 已配置性、最低 payout、payout 费用、`balance_pool` 是否支持自动 USDT/USDC 结算。开发期间未触发任何 payout，未向任何钱包发送资金。

## 10. 安全不变量（全部保持/新增）

浏览器重定向永不入账 · 验签先于解析（401 拒绝，无签名头明确报错）· 事件 id 去重 + 排他 settleClaim + 状态幂等三层防重放 · 金额/币种不符停放人工审 · 未知发票/未知事件停放（`highriskpayUnmatched` + ledger）· 测试模式发票可见审计（`highriskpay_test_mode_checkout`）· 密钥仅服务端 env、bundle/日志/仓库零泄漏 · admin 紧急开关（默认 ON）· 402pay/Rampex/手动/加密通道代码路径零改动。
