京东全屋家电需求诊断顾问 V9｜Cloudflare Pages + DeepSeek
============================================================

一、产品定位（与 V8 的重要差异）
- 客户先填写少量信息或直接对话；AI 先诊断、补足关键需求，不直接生成可成交的购买方案。
- 只输入预算时，优先识别户型、装修阶段、嵌入式/独立摆放、空间尺寸和水电条件。
- 根据已有信息形成“需求诊断摘要 + 待确认项”，由导购二次优化并核对具体 SKU、尺寸、价格、安装条件。
- 页面改为左侧 40% 需求与 3D，右侧 60% 智能体。删除原独立右侧选品栏和页面底部商品列表。

二、3D 能力说明
- 无户型图：默认样板房，可拖动旋转、鸟瞰/沉浸视角切换。
- 上传图纸：客户明确同意识图后，DeepSeek 识别可见房间的粗略相对位置；模型用归一化矩形构建近似概念户型。
- 家电意向：从左侧选品类，或在独立弹窗搜索用户提供的 626 条历史 SKU，加入概念 3D 中的简化家电类别模型；已放置物体支持拖动位置。
- 简化模型不代表对应 SKU 的实物外形、尺寸或安装位置；没有实现真实家电 GLB 模型下载、精确施工图恢复或全景照片级 VR 漫游。
- sample-house.webp 是样板房的静态视觉底图；三维引擎加载后交互模型覆盖底图。Three.js 引擎通过公网 CDN 加载，需要网络连接。
- 部分家电未在626条历史目录中覆盖；同样允许记录为待导购匹配的品类需求。

三、更新到你现有的 GitHub + Cloudflare
1. 在电脑上解压本 ZIP。不要把 ZIP 直接当成单个文件上传。
2. 打开你已有的 GitHub 仓库： https://github.com/wck-sc/123 。
3. 选择 Add file → Upload files，把解压后的 public 和 functions 两个文件夹完整拖入，保留文件夹层级，提交 main 分支。
4. 确认 GitHub 中能看到以下文件：
    public/index.html
    public/style.css
    public/app.js
    public/scene.html
    public/sample-house.webp
    public/catalog.json
    public/guide-qr.png
    functions/api/chat.js
    functions/api/floorplan.js
    functions/api/status.js
    functions/_lib/common.js
    functions/_lib/catalog.js
5. Cloudflare → Workers & Pages → 123 → Deployments 查看新的 main 提交是否部署成功。
6. 保持 Framework preset=None、构建命令留空、构建输出目录 public、根目录默认。Cloudflare Pages 会在仓库根目录发现 functions。
7. 原先 Cloudflare Production 环境里的 DEEPSEEK_API_KEY 可继续使用，不要重新上传密钥到 GitHub，更不要把密钥发给别人。
8. 打开 https://123-880.pages.dev/ 并 Ctrl+F5 刷新。测试 /api/status 返回 mode=diagnostic；输入“我只有8万预算”，确认智能体会先问嵌入式/户型等关键问题，而不是直接报商品成交方案。
9. 测试图片前需在上传模块勾选“同意发送至模型服务”，再点“识别并生成概念3D”。

四、Token/成本控制（请重视）
- V9 的 chat 单轮最大输出 1,250 tokens，历史只携带 4 条短对话，限制候选 SKU 数量；识图单轮最大输出 1,050 tokens。
- 页面 admin 模式：在网址后加 ?admin=1 可以查看“本次会话 Token”统计；此统计不是账号总消耗，也不作为费用结算依据。
- 如果仅设置 DEEPSEEK_API_KEY，服务端只有单请求限额；没有跨用户、跨会话的月度用量限制。
- 想在服务端启用 *近似* 月度用量软限制：Cloudflare 创建 Workers KV 命名空间，在现有 Pages 项目设置 → Bindings 添加 KV namespace 绑定，绑定名严格填 USAGE_KV。可选变量 MONTHLY_TOKEN_SOFT_CAP（默认300000）；DAILY_REQUEST_SOFT_CAP（默认30）。重新部署后 /api/status 返回 quotaGuard=true。
- 注意：KV 是最终一致性存储，多并发下计数不是原子操作；此方案不能保证精确硬封顶。真正的硬成本限制应结合模型供应商平台限额/余额、独立的强一致计量服务、速率限制及监控告警。试点不建议直接向大量客户无保护开放。
- DeepSeek 价格会变，按官方定价与实际 usage.prompt_tokens、usage.completion_tokens核算；识图的图片 token 通常不同于纯文字，不能只按图片数量估算。
- 上线前建议 Cloudflare WAF/Turnstile 加保护，避免恶意刷 API；并测定每条诊断对话平均 Token 成本和转人工需求完整率。

五、试点评估建议
- 建议小范围选若干导购试用，采集“有效诊断完成率、需求字段完整率、导购平均需求收集时长、客户体验反馈、AI消耗 Token/有效诊断数”。
- 对照传统人工沟通组，验证是否减少重复追问；对成交率的提升不能仅凭静态页面推断。
- 2026-11-01 的部分历史 SKU 目录仅用于意向匹配，无实时售价、库存、商品图片。不要将品类 3D 示意模型视为实物模型。

六、出错排查
- /api/status ready:false：检查 Cloudflare Production 的 DEEPSEEK_API_KEY 并重新部署。
- /api/chat 401/402/429：检查 DeepSeek 密钥/额度/调用次数限制。
- 未看到新版页面：核对 Cloudflare build output directory 是 public，之后部署最新 GitHub main 提交。
- Three.js 3D 始终不出现：检查 JS CDN 是否能访问、浏览器 WebGL/硬件加速是否可用。
- 某些 SKU 无法放置：尝试只选品类，型号只作为需求记录；目录不是完整商品系统。

七、安全与隐私
- 不要把客户户型图、联系方式或敏感信息写入公开 GitHub 仓库。图纸在同意后发往外部模型服务供本次识别。
- 所有输入都应被视为不可信数据；上线前对开放接口增加频率控制、内容安全和隐私告知流程。
- 曾经在聊天里公开过的旧 API Key 应撤销，Cloudflare 使用重新生成的安全密钥。
