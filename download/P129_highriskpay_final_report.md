# PHASE 129 — HighRiskPay Visa/Mastercard 存款网关集成 — 最终报告

**结论（一句话）：** 按任务自身的硬性规则（"If official API documentation or merchant credentials are missing, stop the integration at that dependency … Do not create a fake working integration."），集成在**缺失依赖处停止**：HighRiskPay 的官方商户 API 文档与商户凭据均不可获得，因此**未编写任何针对 HighRiskPay 的代码**（零虚构端点/签名/字段），生产环境保持上一相位（P128b，`b5e4979`）完全不动，所有现有支付方式零风险。

---

## 1. 支付架构审计发现（PART 1，完成）

生产仓库 `/home/z/my-project`（= DeeYoRCEE/inspiretrade，main）现有支付体系是一个成熟的双 provider 架构，新增第三方 rail 的插入点已经存在且被 Rampex（P113）验证过两次：

| 组件 | 文件 | 机制 |
|---|---|---|
| 402pay 纯核心 | `api/_src/wallet/pay402-core.ts` | 纯函数模块（无 firebase 依赖，可直接单测）：create 请求构造、**Standard Webhooks** 签名校验（HMAC-SHA256, `v1,<base64>`）、事件归一化（未知类型→pending，永不误判 paid）、费率事实解析（`fee_payer`/`reporting` 块，百分比从不本地捏造） |
| 402pay 适配器 | `api/_src/wallet/pay402.ts` | 仅 fetch + HttpError；fail-closed（无 `PAY402_SECRET_KEY`/`PAY402_WEBHOOK_SECRET` 则 rail 不存在） |
| Rampex 纯核心 | `api/_src/wallet/rampex-core.ts` | 同构孪生：`X-API-Key` 认证、**HMAC-SHA256(hex) 原始体验签**（官方测试向量入单测）、`decideRampexSettlement` 纯决策 |
| 结算层 | `api/_src/wallet/orders.ts` (1028 行) | `payments/{uid}/{id}`（pending）+ `payRefs/{reference}` 反查 + `paymentIndex` 管理镜像；**结算只认验签后的 webhook**；事件去重（`payEvents/{eventId}`）+ **排他 settleClaim 事务**（并发/重放绝不双入账）；金额/币种不符→`mismatch` 待人工审，绝不自动入账 |
| 分发器 | `api/_src/wallet/index.ts` | 单一 serverless（`/api/wallet?action=…`；Vercel Hobby 12 函数上限决定了单函数分发设计）；webhook 分支在用户鉴权之外、验签在前、解析在后 |
| 手动存款 | `api/_src/wallet/deposit.ts` + `api/_src/admin/deposits.ts` | 用户申请→owner 审批→原子入账 |
| 存款 UI | `client/src/pages/WalletPage.tsx` (761 行) | provider 选择（402pay 卡 / Rampex）、pending/resume（1h 新鲜度 + supersede）、success/cancel 回跳处理（**回跳只改 UI，从不入账**）、暗色移动端适配 |
| Admin | `pay-settings` 探针、`pay-probe`、平台设置紧急开关 | 卡通道健康守卫（P97/P98.5 owner 优先，不与 dashboard 拉锯） |
| 已核实的关键安全不变量 | — | ① 浏览器 success 重定向永不入账 ② 验签前不解析 ③ 金额/币种双重守卫 ④ 幂等（状态位+事件去重+排他 claim 三层）⑤ 费率只记录 provider 报告值 ⑥ 密钥仅服务端 env |

**结论：新增 HighRiskPay 的最干净路径 = 复制 Rampex 模式**（新增 `highriskpay-core.ts` 纯核心 + thin adapter + `orders.ts` 结算分支 + dispatcher action + WalletPage 方法卡），对 402pay/Rampex/手动/加密路径零改动。

## 2. 使用的 API 文档

**不存在可用的官方文档。** 尽调记录（全部为真实抓取）：
- `https://highriskpay.com/payment-integrations` — 纯营销页："integrations may use APIs, plugins…" 属审批后托管服务；**无任何端点/密钥/签名/开发者链接**；底层网关平台（NMI/Authorize.net/CB9 等）零提及。
- `https://highriskpay.com/faq/` — 无网关平台名、无 API、无 sandbox/test mode、无 webhook 概念；结算模型为"ACH 直存美国对公账户，约 2 个工作日"。
- 站点无 `/docs`、`/api`、`/developers` 任何路径。
- 另注：搜索中出现的 `highriskpay.top`（"High-Risk Payment Gateway — API, Plugins & Hosted Checkout"）**不是** highriskpay.com 官方域，来源可疑，未采信。

**关键矛盾信号：** 任务给的商户面板设置（fee mode ABSORB、markup 0.00%、settlement mode `balance_pool`、payout threshold `5000000`、settlement wallet）与 highriskpay.com 公开产品模型（ACH→美国银行账户）**完全对不上**——说明该商户账户背后的实际网关是另一平台。若按猜测搭建（如假设 NMI），即是任务明令禁止的"发明 API"。

## 3. 已更改文件

**无。** 集成代码为零（见结论）。本报告与下述准备清单是唯一交付物。仓库 HEAD 保持 `b5e4979`（P128b）。

## 4. 所需环境变量（到位后即用，命名遵循仓库现有约定）

```
HIGHRISKPAY_API_KEY        # 商户 dashboard 生成的 API 密钥（仅 Vercel 服务端 env，绝不进前端/日志/GitHub）
HIGHRISKPAY_WEBHOOK_SECRET # webhook 签名密钥（若 provider 用别 scheme 则相应调整）
HIGHRISKPAY_API_URL        # 官方文档给出的 API base（可选 env 覆盖，代码内置文档默认值）
```
（具体字段名以官方文档为准——这正是缺失的依赖。）

## 5. 凭据是否可用

**不可用。** 仓库无 HighRiskPay 痕迹（`grep -rin highrisk` 零命中）；本地 `.env` 仅含 `DATABASE_URL`；文档化的 Vercel env 集合中无任何 HighRiskPay 键；用户未上传凭据文件。

## 6. Sandbox checkout 是否工作

**未测试 — 无文档、无凭据、无 sandbox 说明。** highriskpay.com 公开材料无 test mode；402pay/Rampex 同类 provider 亦为"真金白银"模式，故自动测试全部基于纯核心单元测试 + 官方测试向量（如 Rampex 的做法），绝不真实扣卡。

## 7. Webhook 验证结果

**未实现/未验证**（不发明签名方案）。仓库已有两套可直接复用的验签骨架：Standard Webhooks（402pay）与 HMAC-SHA256-hex 原始体（Rampex，含官方测试向量）——HighRiskPay 文档到位后按其 scheme 落地并以同样的"验签→事件去重→排他 claim→金额/币种守卫→入账"管线接入。

## 8. 入账测试结果

**未执行**（无集成代码）。现有管线的 11 项要求场景（成功/失败/待定/坏签名/重复 webhook/金额错/币种错/过期/重复通知/用户取消/前端未授权确认）在 402pay/Rampex 两轨已有等价测试（`tests/p113-rampex.test.ts`、`tests/wallet.test.ts`），HighRiskPay 接入时按同一模板补齐。

## 9. 真实 Visa/Mastercard 处理是否已验证

**否。** 且在 provider 完成一笔真实授权测试交易之前，不会在 UI 声称 Visa/Mastercard 可用（任务 §5 要求）。

## 10. Git commit 与部署状态

**无新 commit、无部署**——生产保持 `b5e4979`（P128b）。这本身满足"Preserve all existing deposit methods / 现有支付方式仍工作"：线上未动，402pay、Rampex、手动申请、钱包余额、Whop 全部原样。全套件/tsc/build 亦未引入变化。

## 11. 剩余人工准备（解锁集成的精确清单）

从商户 dashboard / 对接经理处取得以下**每一项**（缺一即保持停止态）：
1. **网关平台身份与官方 API 文档 URL**（create payment session 端点、认证头、请求/响应字段、金额与币种格式）。
2. **Webhook 合同**：回调 URL 配置入口、签名 scheme（HMAC?哪一种 header?测试向量）、事件类型与状态枚举、重试策略。
3. **凭据**：API key（live + 若有 test key）与 webhook secret → 配置到 Vercel 服务端 env。
4. **Sandbox/test mode** 是否存在及其入口。
5. **Payout 配置核实**（任务 §6，无一可假设）：`5000000` 的**币种与单位**（不是假设 USDT）；settlement wallet 是否已配置、币种、最低 payout、payout 手续费；`balance_pool` 是否支持自动 USDT/USDC 结算；ABSORB 模式下 provider 费率规则（从商户实收中扣除的确切规则）。
6. **卡组织/国家限制**与 KYC 表述边界（UI 只做如实展示）。

**文档到位后的落地路径（已勘察，约一次会话工作量）：** 新增 `api/_src/wallet/highriskpay-core.ts`（纯核心：config fail-closed、create 请求构造、验签、事件归一化、纯结算决策）→ `highriskpay.ts`（thin adapter）→ `orders.ts` 增加 `createDepositHighRiskPayCheckout`/`settleHighRiskPayEvent`（复用 `payRefs`/`payments`/`paymentIndex`/`supersedeOlderPending`/`claimSettlement` 全套）→ `index.ts` 加 `highriskpay-checkout`/`highriskpay-webhook` action → `WalletPage.tsx` 加 Visa/Mastercard 方法卡（明示精确扣款额；ABSORB=客户恰付 $100，无 12% 附加费，费率事实仅记录）→ 11 场景测试（复用 Rampex 模板 + 官方向量）→ tsc/build → 仅在真实授权测试交易成功后才对用户开放该选项。
