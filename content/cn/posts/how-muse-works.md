---
title: Muse 解密：围绕安全设计的 Personal Agent 架构
date: 2026-12-16
categories: ["AI"]
draft: false
---

>1. 本文根据 2026-12-16 的 Muse 版本撰写
>2.  本文基于网络公开资料和逆向客户端分析，不一定完全符合 Meta 内部实际实现
>3. 本文文字部分纯手工撰写，图表部分由 AI 根据分析生成

在 Muse 出来前，其实我已经在 Personal Agent 方面做了一些研究和工作，但是当时更多是在工程上，而非产品层面。在那个时间点，事实上，我觉得大部分人心中对一个 Personal Agent 的产品形态是没有概念的，在当时，最流行的做法是，给一个普通的 Agent Loop 一个独立的电脑，再加上一些零零碎碎的业务功能，比如能接入 Telegram，能富文本展示一些对话消息，能主动提醒用户一些事情。从这些粗面来看，其实各家 Personal Agent 差异都不大。

但是在深入体验了 Muse 之后，我发现其中很多门道是我之前不曾设想的，不仅在产品上 Muse 有非常多的创新，在技术上，也是做了非常多有价值的探索。所以我觉得非常值得作为一个案例，深入研究。特别是在全民 AI Coding 大跃进的当下，我觉得 Muse 是少数几个我觉得完全靠 Vibe Coding 无法设计出来的产品。

## 产品形态

### Main Chat 设计

在用户视角，Muse 只有一个主聊天窗口，另外提供 Side Chat 作为用户主动的进行上下文隔离的 Chat。但是正常的使用情况下，绝大部分场景应该都发生在 Main Chat。所有 Chat 都共享同一套记忆。

Muse 也有 Subagent 的概念，但是 subagent 的存在目的主要是为了异步和并发执行任务，比如我丢给它 12 个信用卡账单 PDF 文件让它分析，它有可能会起 12 个 subagent 分开来读取和处理，然后汇总给 main agent ，在这个过程中，main agent 依然可以进行聊天，同时 main agent 也没有这些 subagent 中间工具调用的细节信息。另外，subagent 创建的时候，是会继承 main agent 的上下文的。

虽然底层有这些复杂的细节，但是从用户视角是完全透明的，用户体验到的就是一个普通的类似 ChatGPT 的 session，并不知道背后发生了这么多细节，特别是，去掉了传统 Agent 聊天页面的那个展示工具调用的过程信息透出，这部分信息仅仅展示在 Muse 头像底部，并用不同的 Muse 吉祥物动画来展示状态。

### Memory 设计

#### Memory 架构

Muse 的 Memory 架构如下：

```mermaid
flowchart TB
    subgraph Sources["Information Sources"]
        Chat["Conversations"]
        Tools["Tool Results"]
        Events["External Events"]
        Feedback["User Feedback"]
    end

    subgraph Write["Memory Formation"]
        Extract["Claim Extraction"]
        Verify["Evidence Verification"]
        Reconcile["Conflict Resolution"]
        Consolidate["Memory Consolidation"]

        Extract --> Verify
        Verify --> Reconcile
        Reconcile --> Consolidate
    end

    subgraph Storage["Persistent Memory"]
        Core["MEMORY.md"]
        Daily["Daily Journals"]
        People["People and Groups"]
        Bank["Knowledge Bank"]
        Claims[("PostgreSQL Claims")]
    end

    subgraph Retrieval["Memory Retrieval"]
        Keyword["Keyword Search"]
        Vector["Vector Search"]
        Rerank["Jina Reranker"]
        Context["Context Assembly"]

        Keyword --> Rerank
        Vector --> Rerank
        Rerank --> Context
    end

    Agent["Hatch Agent Loop"]

    Sources --> Extract
    Consolidate --> Storage

    Storage --> Keyword
    Storage --> Vector
    Core --> Context
    Context --> Agent
    Agent --> Sources

    style Write fill:#e0f2fe,stroke:#0284c7
    style Storage fill:#dcfce7,stroke:#16a34a
    style Retrieval fill:#fef3c7,stroke:#d97706
    style Agent fill:#2563eb,color:#fff
```

本地 Memory 文件目录如下：

```mermaid
flowchart LR
    Home["Home Directory"]

    Home --> Profile["USER.md"]
    Home --> Core["MEMORY.md"]
    Home --> Memory["memory/"]
    Home --> Dreams["dreams/"]
    Home --> Behavior["PROACTIVE_PREFERENCES.md"]

    Memory --> Daily["YYYY-MM-DD.md"]
    Memory --> People["people/"]
    Memory --> Groups["groups/"]
    Memory --> Bank["bank/"]

    Bank --> World["world.md"]
    Bank --> Experience["experience.md"]
    Bank --> Opinions["opinions.md"]

    Dreams --> Alignment["ALIGNMENT_SYNTHESIS.md"]

    style Core fill:#2563eb,color:#fff
    style Memory fill:#dcfce7
    style Dreams fill:#fef3c7
```

`USER.md` 和 `MEMORY.md` 没什么好说的，就是用户画像和长期记忆。`Daily Journals` 就是一些每天的记忆日志，也是很普遍的设计。

比较特别的是这里的 `People and Groups` 记忆，这里保存了用户的社交关系，并且在上下文中额外给予了权重。我举个例子，我把我邮箱和社交网站的数据喂给它后，它一共给我在 people 下建立了 16 个目录，其中 3 个是我的亲人，还有 8 个是和我有交易往来的人，还有 5 个是网红明星。这个设计为什么非常重要？举个例子，当我周三买了一个防霉的胶水，要补墙面接缝的漏洞时，Muse 会提醒我，周五我亲人要来我家里，最好周四之前涂，因为它要24小时不能接触水。然后我再查一个脱口秀的门票时，它又会问我，要买两张还是一张，因为它可能认为我会和那个人一起看。这种体验是目前所有其他 Agent 很难给我带来的，很细节但是又非常舒适。

另外 Muse 还有一个独特的 Claims 记忆。人的 Claim 很重要，但是往往又特别容易变。比如我可能本来很爱喝咖啡，但是突然心悸了，然而我就戒掉了咖啡。如果只是存在 Markdown 文件里，有两种做法，要么你精确找到包含咖啡偏好的那个文件，然后让 LLM 自行修改它，要么你就再写一条文本描述用户现在不喜欢喝咖啡了。但无论哪种做法，对模型其实都不是很友好，维护起来也很费劲。Markdown 文件最擅长的其实是 append-only 的写入和基于 grep 的检索。所以 Muse 特地为了这种需求，建了一个 PostgreSQL 数据库，类似这种需求，可以通过数据库的方式来维护 claims 的前后关系，当前状态。比如，咖啡这个 claim 在数据库的存储大概为：

| ID | Claim | Status | Supersedes | predicate
|---|---|---|---|---|
| C1 | Likes coffee | Superseded | — | coffee_preference |
| C2 | Drinks decaf only | Active | C1 | coffee_preference |

这样就能有依赖关系的知道用户的完整 preference 变化路径了。

#### Memory 检索

Memory 的检索路径为：

```mermaid
flowchart TB
    Query["User Query"]

    Query --> Keyword["Keyword Search"]
    Query --> Embedding["Local Embedding Model"]

    Keyword --> FTS[("PostgreSQL FTS")]
    Embedding --> Vector[("pgvector")]

    FTS --> Merge["Merge Candidates"]
    Vector --> Merge

    Merge --> Reranker["Local Jina Reranker"]
    Reranker --> Results["Relevant Memory Entries"]

    Results --> Source["Read Source Context"]
    Source --> Prompt["Prompt Assembly"]
    Prompt --> LLM["Remote LLM"]

    style Embedding fill:#dcfce7
    style Reranker fill:#dcfce7
    style LLM fill:#ede9fe
```

关键词检索用来快速找到直接相关的内容，向量搜索用来找到语义相关的内容，然后再合并进行重排序。Muse 基本融合了市面上所有主流的记忆存储方式，尽可能让 Agent 的记忆是全面的。

#### Memory 写入

Memory 目前有四条写入路径：

| Mechanism | Trigger | Executor | Purpose |
|---|---|---|---|
| In-session Memory | During conversation | Main Agent | 即时记住重要信息 |
| Memory Consolidation | Hourly, with new signals | Background Worker | 提取、验证、整理和纠正记忆 |
| Relationship Maintenance | Hourly | Background Worker | 维护人物和群体关系 |
| Dreaming | Nightly | Background Worker | 反思互动，调整对用户的理解 |

这些路径本身都是 Agent 工程比较通用的技术，除了维护人物关系比较新颖，其他都属于常规设计。

#### Memory 上下文工程

下面是 Memory的所有文件，被注入到上下文的策略。所有独立的文件都是会被自动注入上下文开头的。

| File | Purpose | Loading strategy |
|---|---|---|
| `AGENTS.md` | Operating instructions | Automatic |
| `SOUL.md` | Personality and tone | Automatic |
| `TOOLS.md` | Tool and environment notes | Automatic |
| `IDENTITY.md` | Agent identity | Automatic |
| `USER.md` | User profile | Automatic |
| `MEMORY.md` | Curated long-term memory | Automatic |
| `memory/people/INDEX.md` | Relationship index | Partial injection |
| `memory/people/*.md` | Individual profiles | On demand |
| `memory/YYYY-MM-DD.md` | Daily memories | Retrieval |
| `memory/bank/*.md` | Historical knowledge | Retrieval |

### Proactivity 设计

Personal Agent 的主动提醒功能是最难设计的一个功能，如果一个 Agent 给你发了三次提醒，都是你不感兴趣的内容，你大概率就会降低对它的期待，甚至直接卸载了。但是如果发了一个提醒，突然让你想起来一件差点忘记要做的重要的事情，又会让你觉得一个月就花了 20 块钱买到这个服务值了。

Proactivity 是一个非常重业务逻辑的机制，因为模型的智能不一定能很好理解，一件事情对人类的重要性差异。所以目前 Muse 针对不同类型的任务设计了不同提示词来优化用户的体验。

Proactivity 的完整流程如下：

```mermaid
flowchart TB
    subgraph Sources["Information Sources"]
        A["Conversations"]
        B["Memory and Relationships"]
        C["Connected Services"]
        D["Goals and Ongoing Tasks"]
    end

    subgraph Discovery["Background Discovery"]
        E["Signal Collection"]
        F["Context Enrichment"]
        G["Candidate Generation"]
        E --> F --> G
    end

    subgraph Intelligence["Proactive Intelligence"]
        H["Urgency Classifier"]
        I["Evidence Verification"]
        J["Message Composer"]
        K{"Worth Interrupting?"}
        H --> I --> J --> K
    end

    subgraph Delivery["Delivery Control"]
        L["Time Window"]
        M["Notification Budget"]
        N["User Activity"]
        O["Expiration and Deduplication"]
        P{"Eligible for Delivery?"}
        L --> P
        M --> P
        N --> P
        O --> P
    end

    subgraph Experience["User Experience"]
        Q["Chat Message"]
        R["Push Notification"]
        S["User Feedback"]
    end

    Pref[("PROACTIVE_PREFERENCES.md")]
    Queue[("Pending Candidates")]
    Drop["Suppress"]

    Sources --> E
    G --> H

    Pref --> H
    Pref --> J

    K -->|Yes| Delivery
    K -->|No| Drop
    K -->|Later| Queue

    P -->|Yes| Q
    P -->|Wait| Queue
    P -->|Expired| Drop

    Queue -.->|Reevaluate| H

    Q --> R
    Q --> S
    S --> Pref

    style Discovery fill:#eff6ff,stroke:#2563eb
    style Intelligence fill:#fef3c7,stroke:#d97706
    style Delivery fill:#f0fdf4,stroke:#16a34a
    style Experience fill:#f5f3ff,stroke:#9333ea
    style Drop fill:#fee2e2,stroke:#ef4444
```

#### PROACTIVE_PREFERENCES.md

每个用户有自己独立的提醒偏好管理，比如有些人认为老婆相关的信息必须高优提醒。

#### Urgency Classifier

Muse 会把候选事件分成四个级别：

| Level | Meaning | Example |
|---|---|---|
| Suppress | Ignore | 广告、问卷、普通订单回执 |
| Normal | Useful but not urgent | 关注的商品降价 |
| High | Time-sensitive | 明天的会议发生冲突 |
| Urgent | Immediate attention required | 即将起飞的航班突然取消 |

#### Evidence Verification

提醒在发送之前也需要验证是否真的有必要，比如有两封邮件，一个是预定酒店，一个是取消酒店。如果没有进行事实校验，就容易发出失效的提醒。

#### Notification Budget

提醒需要设置 Budget，每次提醒都会消耗 Budget，并且随着时间间隔增加，Budget 也应该增加。

## Agent 架构

Muse 的 Agent Loop 本体运行在一个用户专属的 24 小时运行的 VM，这种技术选型的缺点非常明显，就是成本非常高，且用户自己的个人 VM 需要持续在线，另外，VM 内部也要做到非常好的健壮性设计，不能让 Agent 可以随意搞坏环境（自己玩过 openclaw 的人应该都有环境被搞坏的经历）。另一种技术路线就是把 Agent Loop 搬到服务端，用户的沙箱仅作为一个运行时启动的外挂工具，这样成本可以做到非常低。Meta 依然选择用这种偏重资产的方案，我认为这里有一个最重要的产品思考和价值观是，「对于 Personal Agent 最重要的是什么」？

对于很多人来说，一个能够接入个人历史所有邮件的系统，是不允许存在任何泄漏用户隐私的可能性的。任何一个 Personal Agent，无论产品做得再好，一旦发生一次用户隐私泄露问题，这个产品就会从地球上消失了。且不说还会伴随着巨额的赔偿问题。所以 Muse 的大部分工程复杂度，都是在专注于解决安全问题。如果不考虑安全性问题，今天再搞一个 OpenMuse 其实是分分钟的事情，但是它的安全基础，是小公司很难短时间抄袭的，而且部分设计是很有技术含量的，不是 vibe coding 下就能实现的。

下面是 Muse 的整体架构图，可以看到，即便已经做到本地 VM 了，还是有大量的组件在为安全性兜底。

```mermaid
flowchart TB
    Client["Mac / iOS Client"]

    subgraph VM["Dedicated Cloud VM · Per User"]
        Gateway["Device Gateway"]

        subgraph Sandbox["Runtime Sandbox · systemd-nspawn"]
            Hatch["Hatch Daemon — Agent Loop"]
            Context["Context Manager"]
            Skills["Skills"]
            Tools["Shell / Python / CLI"]
            Subs["Subagents"]
            Files[("Workspace & Memory")]

            Hatch <--> Context
            Hatch --> Skills
            Hatch --> Tools
            Hatch <--> Subs
            Tools <--> Files
            Context <--> Files
        end

        subgraph Services["Privileged VM Services"]
            DB[("PostgreSQL")]
            Proxy["Inference Proxy"]
            Sentinel["Sentinel — Egress Control"]
            Auth["Authd — Credential Manager"]
            Safety["Safety Classifiers"]
            Connector["Connector Workers"]
            Browser["Browser Broker"]
        end

        Gateway <--> Hatch
        Hatch <--> DB
        Hatch <--> Proxy
        Proxy <--> Safety
        Tools --> Sentinel
        Tools --> Connector
        Connector --> Sentinel
        Auth -.->|Credential Injection| Sentinel
        Hatch <--> Browser
    end

    Client <-->|Encrypted WebSocket| Gateway
    Proxy <-->|Model Inference| LLM["Meta LLM Infrastructure"]
    Sentinel <-->|Policy-Enforced Requests| Internet["Internet & Third-Party APIs"]
    Browser <--> BrowserVM["Isolated Browser VM"]

    style VM fill:#f5f7fa,stroke:#64748b,stroke-width:2px
    style Sandbox fill:#e0f2fe,stroke:#0284c7,stroke-width:2px
    style Services fill:#fef3c7,stroke:#d97706,stroke-width:2px
    style Hatch fill:#2563eb,color:#ffffff,stroke:#1d4ed8
    style Sentinel fill:#f97316,color:#ffffff,stroke:#ea580c
    style LLM fill:#ede9fe,stroke:#7c3aed
```

## Agent Infra

Muse 可以说为 Agent Infra 这个领域设置了一个全新的高度，过去的 Agent Infra 概念其实非常无聊，基本上是把后端领域过去的技术重新套了个名词再做一遍，但是 Muse 创造了很多老技术的新应用形式。另外，Meta 作为一个大公司，让我比较钦佩的一点是，这里用到的技术，其实都不算是过度设计。因为在大公司，当公司立项 All in 做一个 Personal Agent 的时候，所有各种团队管他有没有他的事，都会嗅到血腥味要跟你来合作分一杯羹，所以就可能出现大量没必要的组件。但是 Muse 的组件没有一个是不必要的，并且当你把这个 Bar 拉高后，创业公司在技术层面的竞争力就很弱了。

### 通信安全

下面是一条消息从用户设备发出，到经过 Meta 的 Infra 最后到用户 VM 再返回给用户的时序图：

```mermaid
sequenceDiagram
    autonumber

    participant C as Muse Client
    participant E as Meta Edge
    participant I as VM Ingress
    participant H as Hatch Runtime
    participant L as Inference Service

    rect rgb(243,232,255)
        Note over C,I: Connection Establishment
        C->>E: Establish WSS connection
        E->>I: Route to personal VM
        C->>I: Noise XX handshake via Edge
        I-->>C: Handshake response
        Note over C,I: Derive directional session keys
    end

    rect rgb(224,242,254)
        Note over C,H: User Message
        C->>C: Serialize message
        C->>C: Encrypt with Noise
        C->>E: Encrypted request
        E->>I: Forward ciphertext
        I->>I: Authenticate and decrypt
        I->>H: Plaintext via Unix socket
        H->>H: Persist message in PostgreSQL
        H-->>I: Processing status
        I-->>E: Encrypted status
        E-->>C: Forward encrypted status
        C->>C: Decrypt and show typing indicator
    end

    rect rgb(220,252,231)
        Note over H,L: Agent Execution
        H->>H: Retrieve relevant memories
        H->>H: Assemble model context
        H->>L: Request via inference proxy
        L-->>H: Model output stream

        opt Tool execution required
            H->>H: Check permissions
            H->>H: Execute tools
            H->>H: Append tool results
            H->>L: Next inference request
            L-->>H: Model output stream
        end
    end

    rect rgb(255,247,237)
        Note over C,H: Streaming Response
        loop Response events
            H->>I: Response delta
            I->>I: Encrypt with Noise
            I->>E: Encrypted frame
            E->>C: Forward ciphertext
            C->>C: Authenticate and decrypt
            C->>C: Render message
        end
        H->>H: Finalize conversation state
        H-->>C: Encrypted completion via Ingress and Edge
    end
```

可以看到，在基本的 TLS 加密之前，Muse 还增加了一层 Noise 应用层加密，密钥保存在用户自己的 VM 里。所以在通信的中间层，用户的信息是加密的。

### VM 内的容器隔离

一般的设计上，每个人有一个自己独占的 VM 已经可以算是比较安全的隔离了，但是 Muse 在 VM 之内，还有一层容器隔离：

```mermaid
flowchart TB
    subgraph Host["Physical Server"]
        Hypervisor["Cloud Hypervisor"]

        subgraph VM1["User A · Personal VM"]
            Kernel["Linux Kernel"]

            subgraph Container["Runtime Container · systemd-nspawn"]
                Agent["Hatch Agent Loop"]
                Shell["Shell / Python"]
                Skills["Custom Skills"]
                Files["Workspace"]
                Sub["Subagents"]

                Agent --> Shell
                Agent --> Skills
                Agent --> Sub
                Shell --> Files
            end

            subgraph Protected["Protected VM Services"]
                Auth["Credential Vault"]
                Sentinel["Sentinel"]
                DB[("PostgreSQL")]
                Proxy["Inference Proxy"]
                Safety["Safety Classifiers"]
                Ingress["Ingress Proxy"]
            end

            Container <-->|Restricted IPC| Protected
            Kernel --- Container
            Kernel --- Protected
        end

        subgraph VM2["User B · Personal VM"]
            Kernel2["Linux Kernel"]
            Runtime2["Agent Container"]
            Services2["Protected Services"]
            Kernel2 --- Runtime2
            Kernel2 --- Services2
        end

        Hypervisor --- Kernel
        Hypervisor --- Kernel2
    end

    style Host fill:#f8fafc,stroke:#64748b
    style VM1 fill:#eff6ff,stroke:#2563eb,stroke-width:2px
    style VM2 fill:#eff6ff,stroke:#2563eb,stroke-width:2px
    style Container fill:#fee2e2,stroke:#ef4444,stroke-width:2px
    style Protected fill:#dcfce7,stroke:#16a34a,stroke-width:2px
```

Container 用的是类似 Docker 的 `systemd-nspawn` 技术，本质和 Docker 的差别不大，但它是由 systemd 管理的更接近操作系统原生的方式。

之所以要额外再加这一层容器隔离，是因为在这种个人 VM 架构下，用户所有隐私数据都是保存在本地的，而 Agent Loop 的运行过程其实是很难可信的，有可能被外部攻击产出恶意代码，所以 Agent Loop 本身的执行也是要被隔离开来的。

#### 容器 Root 权限隔离

这一层用的是 Linux User Namespace 提供的隔离机制，虽然 Agent 容器里看到的是 root 权限，但是在 VM 侧依然是普通用户。

#### 容器文件系统隔离

```mermaid
flowchart LR
    subgraph Container["Container Filesystem"]
        A["/home/hatch"]
        B["/workspace"]
        C["/opt/hatch"]
        D["/tmp"]
    end

    subgraph VM["VM Filesystem"]
        E["User Workspace"]
        F["Tool Images"]
        G["OAuth Credentials"]
        H["PostgreSQL Data"]
        I["Security Configuration"]
    end

    A -->|Mounted| E
    B -->|Mounted| E
    C -->|Read-only| F

    style G fill:#fee2e2
    style H fill:#fee2e2
    style I fill:#fee2e2
```

Agent 容器只能有限访问 User Workspace 目录和 Tool 目录，数据库，特别是 OAuth 密钥信息都在容器之外。Agent 如果要访问这些信息，需要走另外的受控渠道。

#### 容器网络隔离

容器的对外网络访问都需要经过 VM 的 Sentinel 代理才能访问出去。如果 Sentinel 认为有安全风险，它会主动询问用户是否授权。但是这里的难点在于，Sentinel 如何知道这次网络访问有风险？

这是我认为 Muse 最精彩也最有技术含量的一个设计，就是利用内核级别的数据追踪（eBPF+cgroup+Security Module Hooks），识别到某一个进程在之前访问过用户数据，这时候哪怕它只是普通访问一次 HTTPS 请求都非常可疑。但是如果一个进程压根就没有访问过用户数据，那么理论上只要确保它的网络调用本身是安全的就行了。

```mermaid
flowchart TB
    subgraph Container["Runtime Container"]
        Agent["Agent Loop"]
        Python["Python Script"]
        CLI["Connector CLI"]
        NIC["Virtual Network Interface"]

        Agent --> Python
        Agent --> CLI
        Python --> NIC
    end

    subgraph Host["VM Security Services"]
        Worker["Connector Worker"]
        Sentinel["Sentinel"]
        Auth["Credential Vault"]
        Approval["Approval Service"]

        Worker --> Sentinel
        Auth -.->|Inject credentials| Sentinel
        Sentinel <--> Approval
    end

    NIC -->|Controlled egress| Sentinel
    CLI -->|Unix Socket| Worker
    Sentinel --> Internet["Internet"]

    style Container fill:#fee2e2,stroke:#ef4444
    style Host fill:#dcfce7,stroke:#16a34a
```

### 第三方 Connector 安全

我们以 Gmail Connector 的绑定与使用为案例，来看哪些组件参与了这个过程。Gmail 这个例子最特殊，因为对于全世界很大一个人口比例来说，这是大家的身家性命所在，且不论这里面存着的信息有多值钱，它本身也是世界上很大一部分网站的登录入口。有了读取 Gmail 的权限，你肩负的不是 Gmail 本身的安全风险，还可能是整个世界的网络安全风险。所以你可以认为，Gmail 不仅仅只是一个例子，更是对一个 Agent Infra 的压力测试。

#### Connector OAuth 授权

OAuth 的流程有一个最关键的一步就是，Google 会把 authorization code 发给 callback 地址，然后 Muse VM 内的 authd 进程会把这个 code 发给 Google 换取最终的 access token ，这个 authorization code 只能使用一次。所以从架构设计上，Meta 有能力完全不碰这个最关键的 access token ，完全留在 VM 本地。

```mermaid
sequenceDiagram
    autonumber

    box rgb(219,234,254) User Device
        participant C as Muse Client
    end

    box rgb(241,245,249) Meta Shared Cloud
        participant E as Edge Gateway
    end

    box rgb(220,252,231) Personal VM
        participant I as Ingress Proxy
        participant A as Authd
    end

    box rgb(254,243,199) Google Cloud
        participant G as Google OAuth
    end

    Note over C,A: Initialize Connector

    C->>C: Encrypt request with Noise
    C->>E: Connect Gmail
    E->>I: Forward ciphertext
    I->>I: Decrypt request
    I->>A: Initialize OAuth flow
    A-->>I: Authorization URL
    I-->>E: Encrypted response
    E-->>C: Forward ciphertext

    Note over C,G: Google Authorization

    C->>G: Open Google consent page via HTTPS
    G->>G: Authenticate user
    G-->>C: Request permissions
    C->>G: Grant consent
    G-->>C: OAuth redirect with code and state

    Note over C,A: OAuth Callback

    C->>E: Encrypted callback
    E->>I: Forward ciphertext
    I->>I: Decrypt callback
    I->>A: Deliver authorization code

    Note over A,G: Token Exchange — Logical Flow

    A-->>G: Exchange authorization code via HTTPS
    G-->>A: Access token and optional refresh token

    Note over A: Store credentials inside personal VM

    A-->>I: Connection successful
    I-->>E: Encrypted status
    E-->>C: Forward ciphertext
    C->>C: Display connected account
```

#### Connector 执行

完整的流程如下时序图所示，有几个关键点：
1. Sentinel 负责判断 Agent 是否允许执行以及是否要求用户确认。并且，这里 Sentinel 是直接询问的用户的 Client，不经过 Agent，所以 Agent 无法通过提示词注入的方式伪造 Approval。
2. Gmail Worker 需要访问 Google API 获取 Gmail 内容，但是它会先问 Authd 拿到一个 Surrogate token ，这个 token 并不是真的 OAuth access token。
3. Gmail Worker 拿这个 token 访问 Google API，但是网络请求会经过 Sentinel 转发，而 Sentinel 会先检查这个网络请求是否合规，然后再会拿这个 Surrogate token 去问 Authd 换真正的 access token，并最终发出网络请求。
4. Gmail Worker 拿到最终 API 返回后，还有一层关键的敏感信息过滤，比如把 OTP 验证码邮件过滤掉等等。

经过这个流程后，可以看到，不同组件负责自己的那部分工作：
- Sentinel 是除了 Authd 之外，唯一能够明文看到 OAuth access token 的组件，负责所有安全检查
- Authd 专职负责 token 存储，和外发 Surrogate token
- Gmail Worker 把 gmail 相关的业务细节封装起来，比如 Google API 格式，邮件过滤逻辑等等

```mermaid
sequenceDiagram
    autonumber

    box rgb(254,226,226) Runtime Sandbox
        participant A as Hatch Agent / CLI
    end

    box rgb(220,252,231) Personal VM · Protected Services
        participant S as Sentinel
        participant W as Gmail Worker
        participant D as Authd
    end

    box rgb(254,243,199) Google Cloud
        participant G as Gmail API
    end

    rect rgb(239,246,255)
        Note over A: User requests recent hotel emails
        A->>A: Load Gmail Skill
        A->>A: Generate tool call
        A->>S: Request Gmail search permission
        S->>S: Evaluate connector policy

        alt Permission granted
            S-->>A: Allow
        else User approval required
            S->>S: Request approval via Muse Client
            Note over S: Wait for explicit user decision
            S-->>A: Return approval decision
        else Permission denied
            S-->>A: Reject and stop execution
        end
    end

    rect rgb(240,253,244)
        Note over A,D: Authorized Connector Execution
        A->>W: Typed arguments via Unix socket
        W->>W: Validate caller and parameters

        W->>D: Request Gmail credential reference
        D->>D: Verify worker identity and credential scope
        D-->>W: Surrogate token

        Note over W: No real OAuth token exposed
    end

    rect rgb(250,245,255)
        Note over W,G: Network Egress Authorization

        W->>S: HTTP request with surrogate token
        S->>S: Validate destination and IP
        S->>S: Validate HTTP method and path
        S->>S: Validate request against approved scope

        S->>D: Resolve surrogate token
        D->>D: Retrieve stored OAuth credentials

        opt Access token expired
            D->>G: Refresh token via Google OAuth endpoint
            G-->>D: New access token
            D->>D: Update credential store
        end

        D-->>S: Real access token
        S->>S: Replace surrogate with real token
    end

    rect rgb(255,247,237)
        Note over S,G: Gmail API Execution

        S->>G: HTTPS GET messages.list
        G-->>S: Message IDs
        S-->>W: Search results

        loop Each selected message
            W->>S: Request message with surrogate token
            S->>S: Revalidate request and inject credential
            S->>G: HTTPS GET messages.get
            G-->>S: Email content
            S-->>W: API response
        end
    end

    rect rgb(240,253,244)
        Note over A,W: Response Sanitization

        W->>W: Filter one-time passcodes
        W->>W: Filter password reset links
        W->>W: Filter magic login links

        W-->>A: Sanitized email data via Unix socket
        A->>A: Assemble model context
        A->>A: Summarize emails via inference service

        Note over A: Return response to user via Noise
    end
```

### Browser 安全

过去大部分的 Browser 用法就是启动一个 Chromium 进程然后通过 CDP 的方式控制。但裸 CDP 控制的问题是，太容易被通过提示词注入或者 Agent 纯自己犯傻的方式，作出危险的行为。浏览器花了20多年为了安全搞出来各种标准和协议，结果到了 2026 年发现用户根本就不是人类，而且通过 CDP 绕开了过去积累的绝大部分安全机制，其实也是很讽刺的一件事情。

Muse 并没有直接用这种简单方案，而是采用了远端 Browser VM 方案。这个设计也挺明智的，因为 Chromium 内存占用很大，VM 的内存规格不一定够它用，而它本身也并不需要常驻。所以单独的 Browser VM 可以自由控制内存规格，以及生命周期。

整体架构如下：

```mermaid
flowchart TB
    subgraph Device["User Device"]
        User["User"]
        Client["Muse Client"]
        Viewer["Remote Browser Viewer"]

        User --> Client
        Client --> Viewer
    end

    subgraph Personal["Dedicated Personal VM"]
        subgraph Sandbox["Runtime Sandbox"]
            Agent["Hatch Agent Loop"]
            Sub["Browser Subagent"]
            Agent --> Sub
        end

        subgraph Services["Protected VM Services"]
            Broker["Browser Broker"]
            Lease["Browser Lease Helper"]
            Auth["Hatch Authd"]
            Vault[("Credential Store")]
            Safety["Safety Classifiers"]
            Stefi["Stefi Proxy"]

            Broker --> Lease
            Lease --> Stefi
            Auth --> Vault
            Broker <--> Safety
        end

        Sub <-->|Restricted Browser Actions| Broker
    end

    subgraph Infra["Meta Shared Infrastructure"]
        Scheduler["Browser VM Provisioning"]
        Pool["Browser VM Pool"]

        Scheduler --> Pool
    end

    subgraph BrowserVM["Isolated Browser VM"]
        Chrome["Chromium"]
        Profile[("Browser Profile")]
        Display["Remote Display"]
        Network["Browser Network Policy"]

        Chrome <--> Profile
        Chrome --> Display
        Chrome --> Network
    end

    Internet["External Websites"]

    Client <-->|TLS + Noise| Agent
    Stefi -->|Request lease| Scheduler
    Pool -.->|Allocate instance| BrowserVM
    Broker <-->|Controlled CDP| Chrome
    Auth -.->|Secure credential fill| Chrome
    Viewer <-->|Remote viewing and input| Display
    Network <-->|HTTPS| Internet

    style Device fill:#dbeafe,stroke:#2563eb
    style Personal fill:#f0fdf4,stroke:#16a34a
    style Sandbox fill:#fee2e2,stroke:#ef4444
    style Services fill:#dcfce7,stroke:#16a34a
    style Infra fill:#f1f5f9,stroke:#64748b
    style BrowserVM fill:#f3e8ff,stroke:#9333ea,stroke-width:3px
    style Broker fill:#2563eb,color:#fff
    style Chrome fill:#9333ea,color:#fff
```

一个简单的浏览器任务的时序图如下，有几个关键点：

1. 所有浏览器命令都由 Browser Broker 代理发送，Agent 无法直接控制浏览器
2. Browser Broker 并没有直接暴露 CDP 给 Agent，只暴露了一组有限的工具，Agent 没有直接在网页上执行 JS 脚本的能力
3. Agent 甚至看不到 HTML 本身，而是一个 Accessibility Tree Snapshot，降低了 Token 消耗
4. Browser VM 有租期管理，不用的时候就会销毁

```mermaid
sequenceDiagram
    autonumber

    box rgb(220,252,231) Personal VM
        participant A as Hatch Agent
        participant B as Browser Broker
        participant H as Lease Helper
    end

    box rgb(241,245,249) Meta Infrastructure
        participant S as Stefi Service
    end

    box rgb(243,232,255) Browser VM
        participant C as Chromium
    end

    A->>A: Create browser task
    A->>B: Request browser session

    B->>B: Check existing lease

    alt No available browser
        B->>H: Request new lease
        H->>S: Allocate browser environment
        S->>C: Provision browser VM
        C-->>S: Browser ready
        S-->>H: Return lease information
        H-->>B: Browser session ready
    else Existing lease available
        B->>B: Reuse browser session
    end

    B->>C: Establish CDP connection
    A->>B: Navigate to airline website
    B->>C: Execute navigation

    C-->>B: Page observation
    B-->>A: Accessibility tree snapshot

    loop Browser interaction
        A->>B: Request permitted action
        B->>C: Execute CDP action
        C-->>B: Updated page state
        B-->>A: Sanitized observation
    end

    A->>B: Complete browser task
    B->>H: Release browser lease
```

Browser VM 本身是无状态的，但是用户访问网站产生的 Cookies 这些是有状态的。Muse 会把所有浏览器的存储共享到同一个 Chromium Profile 里，然后每次新的 Browser VM 都能拿到这个 Profile。

接下来的问题是 Profile 存在哪里，关于这点 Meta 自身并没有提供更多信息，但是 Chromium 自身的 Profile 是存在一个目录里的，里面有 SQLite 文件也有 LevelDB 文件。并且 Muse 支持同时启动两个 Browser VM，所以还要解决并发写入的问题。这块的工作量是比较大的，安全性可能也有一些复杂的工作要做。

但是虽然 Meta 详细列举了各种其他组件的安全机制，对于 Browser 却披露的比较少，我的猜测是这块的实现机制会比较复杂， 并且很有可能依然在演进之中，所以没有做详细的披露。

## 常见安全疑问

1. Meta 员工是否技术上有能力进入我的个人 VM

	Yes

2. Meta 员工进入我个人 VM 后能做哪些事情

	- 可以修改 Agent Loop 二进制
	- 可以读取本地所有 Memory 文件 和 Workspace 文件
	- 无法获得 Muse 聊天记录
	- 无法获得 Connector OAuth Token
	- 无法获得 Browser Cookies

3. Meta 在合规框架下会获得我哪些数据？

	上面的安全防护有一个最大的“漏洞”就是最终数据会明文发送给推理服务，所以理论上推理服务侧，依然有能力得到所有轨迹信息。且 Meta 的隐私条款也表示了他们会分析轨迹信息。

## Personal Agent 方案横向比较

可以看到，在主流产品里，有公开信息证明的，把 Agent Loop 放到用户自己的 VM 的 Personal Agent 只有 Muse 一家。且它的安全性披露也是较为完整的。

| Security Mechanism | Meta Muse | Claude Duet | ChatGPT Dots | Grok Bot | Perplexity Computer |
|---|---|---|---|---|---|
| Dedicated Cloud Environment | Per User | Yes | Per Dot | Per User | Per Task |
| Agent Harness Location | Personal VM | Undisclosed | Separate from Sandbox | Server-side | Undisclosed |
| Execution Sandbox | systemd-nspawn | Yes | Yes | Firecracker | Firecracker |
| Credential Isolation | Authd | External Vault | Credential Service | Server-side | External Vault |
| Credential Injection | Sentinel | External Proxy | Secure Sign-in | Server-side MCP | Network Gateway |
| Isolated Browser VM | Yes | Yes | Undisclosed | Undisclosed | Undisclosed |
| Independent Action Review | Yes | Yes | Yes | Yes | Yes |
| Network Egress Control | Yes | Undisclosed | Undisclosed | Enterprise Controls | Yes |
| Kernel-level Taint Tracking | Yes | Undisclosed | Undisclosed | Undisclosed | Undisclosed |
| Confidential VM | Optional | Undisclosed | Undisclosed | Undisclosed | Undisclosed |

## 参考资料

### Meta 官方

- [How We Designed Muse](https://muse.ai/blog/how-we-designed-muse)
- [How We Built Safety Into Muse](https://muse.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse)
- [Securing Muse: More Than $1 Million in Bug Bounties Paid Out](https://muse.ai/blog/securing-muse)

### 第三方研究

- [What's in a Muse?](https://rohanadwankar.github.io/posts/sandbox2.html) · Rohan Adwankar
- [I asked Meta’s Muse for its filesystem and it sent me 6.8 GB](https://mouse.dev/blog/muse-runtime-export) · Peter James
- [Muse, in its own files](https://futuresociety.ch/muse-findings/) · Future Society
- [Meta Muse 的后台任务、执行机制与交付记录实测（日文）](https://note.com/shin0log/n/n5419a9e65bbd) · SHINOLOG
- [Muse AI Internals](https://leescot.com/research/muse-ai-internals/) · leescot.com
- [Inside Muse’s browser stack](https://mouse.dev/blog/muse-browser/) · Peter James
- [Inside Meta Muse: Browser, Sentinel and the Shared-Kernel Boundary](https://nebusec.ai/research/inside-meta-muse/) · NebuSec

### 其他 Personal Agent 的安全架构

- [Claude Duet: Safety, Privacy and Security](https://claude.com/resources/articles/claude-duet-safety-privacy-and-security) · Anthropic
- [How We Build Safety, Security, and Privacy Into Dots](https://openai.com/index/how-we-build-safety-security-and-privacy-into-dots/) · OpenAI
- [Grok Bot Security](https://docs.grok.com/grok-bot/security) · xAI
- [Making Space: Secure and Efficient Runtimes for Long-Running Agents](https://www.perplexity.ai/en-GB/hub/blog/making-space-secure-and-efficient-runtimes-for-long-running-agents) · Perplexity



