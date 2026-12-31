# Job Agent by TrueInterview

开源求职技能包，装进你已经在用的 AI agent 就能用：Claude Code、Codex、Cursor、VS Code / GitHub Copilot、Gemini CLI、Windsurf、OpenCode。

告诉它你想找什么，它会：找出值得投的岗位，先确认岗位真实存在、仍在招人，再按你的目标逐个打分；改简历，但不编造任何内容；按你的设置在公司官网投递（由 agent 提交，或填好停在提交按钮前等你），愿意的话每天在你自己的电脑上定时跑一遍；维护投递记录、按时提醒跟进；调研公司、找能帮你内推的人；帮你准备接下来的面试，每天针对你的薄弱点刷题；拿到 offer 后帮你看条款、比薪资、起草谈判回复。

[English](README.md)

## 安装前先了解

有两种用法。默认会连接 TrueInterview 账号，并由 agent 自动投递；两样都不想要，就选本地模式。

| | 连接模式（默认） | 本地模式（`--local`） |
| --- | --- | --- |
| 简历、偏好、表单答案、投递记录存在哪 | 你的 TrueInterview 账号 | 你自己电脑上的文件 |
| 岗位从哪来 | TrueInterview 的实时岗位，加上你列出的公司 | 你列出的公司的公开招聘页，加上网页搜索 |
| 投哪些岗位 | 它自己找到的，匹配分 60 以上，每天最多 30 个 | 你批准过的 |
| 谁按提交 | **agent**，除非你改掉 | **你自己**，除非你改掉 |
| 遇到你没回答过的问题 | 填最可能的答案，并列出来注明是推测 | 一样，而且你提交前就能看到哪些是推测 |
| 在哪里改 | [trueinterview.io/agent/start](https://trueinterview.io/agent/start)，或直接告诉 agent | `profile/profile.yml` 里的 `agent:`，或直接告诉 agent |

两种模式下，雇主都会收到表单上的内容，你的 AI 服务商都能看到 agent 读取的内容；都不会替你注册账号、输入密码或编造经历。Claude 插件版始终停在提交前。[哪些数据发到哪里](#数据与服务)。

## 安装

复制一行到终端里回车，中途不需要你回答任何问题。

**Windows**：打开 **PowerShell**（开始菜单里输入 PowerShell 回车），粘贴：

```powershell
irm https://raw.githubusercontent.com/kevin-2023-code/job-agent/main/install.ps1 | iex
```

**macOS / Linux**：打开 **终端（Terminal）**，粘贴：

```bash
curl -fsSL https://raw.githubusercontent.com/kevin-2023-code/job-agent/main/install.sh | sh
```

已经装了 Node.js 18+ 的话，任何系统都可以用这一行：

```bash
npx -y github:kevin-2023-code/job-agent install
```

它会找到你电脑上所有的 AI agent（Claude Code、Codex、Cursor、VS Code / Copilot、Copilot CLI、Gemini CLI、Windsurf、OpenCode），给每个都装上技能、连上 TrueInterview，并打开登录页。装完会告诉你下一步运行哪一行，比如：

```bash
claude "set me up"
```

agent 会先确认你已登录（新用户在同一个页面注册免费账号），然后读取你的简历，把它推断不出来的问题一次问完，再把简历和投递偏好保存到你的 TrueInterview 账号。之后你的任何改动（改了简历、换了偏好、投出了申请）都会在工作流程中自动上传。

- 只用自己的数据、不连 TrueInterview：PowerShell 先运行 `$env:JOB_AGENT_ARGS="--local"`，终端用 `curl … | sh -s -- --local`。这个选择会被记住，之后重装也不会自动连接；想连接时加 `--connect`。
- 卸载：`npx -y github:kevin-2023-code/job-agent uninstall`（个人文件会保留）。
- 也可以用各 agent 自带的插件系统安装，见英文 README。

## 两种模式

**默认连接 TrueInterview**，安装时加 `--local` 就不连。不连也能用全部功能：

- **连接模式**：登录 TrueInterview MCP 后，agent 能拿到按你匹配度排序的跨公司实时岗位；每家公司真实的面试流程、考点和近期被问到的题；匹配度评分；你的简历和常用表单答案；对每份申请表逐项读取并用你的资料作答；以及和网站同步的投递记录。免费账号就能用。
- **本地模式**：不登录也能用。agent 会用到你的简历、偏好、`knowledge/` 文件夹里的面试笔记和调研，以及你列出的公司在 Greenhouse、Lever、Ashby、SmartRecruiters、Workable、Recruitee 上的公开招聘页。只有当你主动要求试搜免费的美国职位样本时，agent 才会把职位名称发给 thejobsapi.com。

agent 会自己判断当前是哪种模式，不会因为没连服务就停下来。

**遇到不确定的内容，它会先查，而不是猜或者直接问你**。比如申请表里答不上的字段、关于你的某个信息、某家公司怎么面试：连接模式下，它会先查 TrueInterview 上你保存的答案、简历、笔记、以前的对话和这家公司的面试记录，再查本地文件；填表时都查不到的，两种模式都会填最可能的答案，并列出来注明是推测；你纠正一次，之后的表单就用你的答案。想让它先问你，直接告诉它，或设置 `answer_mode: ask_when_unsure`。

## 配合 Muse、千问、Manus 等使用

聊天类和桌面类 agent 没有技能文件夹，所以 job-agent 给每个 agent 准备**一段设置消息**：连上 TrueInterview，写明始终要遵守的规则，并按你选的时间建一个每日定时任务。运行流程和你的设置都在 TrueInterview 账号上，每次运行时现读，之后改设置不需要重新发消息。

- 不想注册 TrueInterview 账号：每个聊天类 agent 的页面里都有一段本地模式的设置消息（`job-agent agent muse --message --local`），只用你给它的简历，先让你批准，并停在提交前。
- 每个 agent 的步骤：[`agents/`](agents/README.md)（Meta Muse、Manus、Grok、千问办公、WorkBuddy、其他 MCP agent）。
- 连接：支持 MCP 登录的 agent 直接登录；其他的在 [trueinterview.io/agent/start](https://trueinterview.io/agent/start) 为这个 agent 生成一把 key（只显示一次），填进 agent 的连接器或凭据设置，不要发在聊天里。
- 设置消息：`job-agent agent qwen --message --time 9:00am` 打印，或从对应页面复制。
- 在 TrueInterview 上选择投递方式：**全自动**（默认：它自己找岗位并提交，匹配分 60 以上，每天最多 30 个）、**先给我挑**（把挑中的岗位加进待投清单并写明理由，你批准后才投）、**只投我加的**；谁来提交（agent 或你自己）；最低匹配分；每天最多投几个。每次运行都会先读这些设置。

## 每天在自己电脑上自动运行

命令行类 agent（Claude Code、Codex、Gemini CLI、Copilot CLI、OpenCode、Cursor 的 agent）用你电脑自带的定时器每天跑一次：macOS 用 launchd，Linux 用 systemd 用户定时器（或 cron），Windows 用任务计划程序。一行设置：

```bash
job-agent schedule install --agent claude --time 8:00
```

每天到点它会在后台启动你的 agent，带上运行流程，只放行一次运行需要的工具（TrueInterview、浏览器、工作区里的文件和 `job-agent` 命令，不会一键全部放行），日志和 agent 的总结写进 `~/job-agent/runs/`。电脑睡眠或关机错过的那次，会在当天晚些时候补跑一次。`job-agent schedule status` 查看下次运行时间和上次结果，`schedule run --now` 立即跑一次，`schedule remove` 取消。每次运行做什么，取决于你在 TrueInterview 上选的投递方式（不连 TrueInterview 时看 `profile/profile.yml` 里的 `agent:`）。

## 更多技能

- `job-evaluate`：先确认岗位仍在招、并且能在公司官网找到同一个岗位，再评估匹配度；另外单独判断这个岗位是否真实（是不是幽灵岗位或骗局），附公司真实的面试记录。
- `job-compare`：几个岗位或几个 offer 并排比较，给出投递顺序和理由。
- `job-research`：调研公司的业务、近期动向、工程文化、可能的挑战和危险信号，每条都注明来源。
- `job-followup`：按阶段和你自己定的节奏告诉你该跟进谁，起草跟进消息，标出已经没有回音的申请。
- `job-offer`：逐条解读合同条款，同口径比较薪资，列出要问律师的问题，起草谈判回复由你发送。
- `job-insights`：从你的投递结果里找规律，推荐相邻职位名称，统计岗位最常要求的技能，检查打分能否预测回复。
- `job-profile`、`job-retro`、`job-pitch`、`job-learn`：用你已有的材料补全个人资料；把你的纠正变成长期规则；向还没发布岗位的公司提案；评估课程、证书和作品集项目值不值得做。

## 刷题与练习

`job-practice`：按优先级告诉你下一步练什么（到期复习、你在投公司的高频题、你的薄弱题型），只给提示不直接给答案，做限时模拟面试（算法、系统设计、OOP、SQL、AI coding），并记录你错在哪里，下次重点练。连接模式下题目来自 TrueInterview 题库，附练习链接。

## 数据与服务

下面列出了各项技能会在什么时候访问哪些服务，以及会发送哪些数据。

| 服务 | 何时使用 | 发送的内容 |
| --- | --- | --- |
| TrueInterview MCP (`https://trueinterview.io/api/mcp`) | 连接模式（默认） | 你问到的职位、公司或表单，以及你要求保存的简历、求职偏好、申请表答案、笔记和投递记录更新。不会发送自愿身份申报的答案、证件号、银行卡号或密码。[隐私政策](https://trueinterview.io/privacy) |
| 雇主的申请页面（通过 agent 的浏览器访问） | 你要求投递，或自动运行时启用了投递功能 | 这份表单的答案和简历文件。连接模式下默认提交，除非你要求在提交前停下。本地模式下默认停在提交前，除非你明确要求提交。 |
| 公开招聘平台 API（Greenhouse、Lever、Ashby、SmartRecruiters、Workable、Recruitee） | `job-agent scan`、`check`、`discover` | 不发送个人信息。只读取 `portals.yml` 中所列公司的公开职位、单个职位的状态或公司的招聘页面名称。 |
| The [Jobs API](https://thejobsapi.com/) | 本地模式下，只有你主动要求试搜免费的美国职位样本时才会使用 | 只发送要搜索的职位名称。无需账号、API 密钥或简历。所有人共用的 500 个美国职位每天在 UTC 零点更新。 |
| TrueInterview 文件链接 | `job-agent download` | 不发送新数据。把链接指向的简历保存到 `output/files/`，方便 agent 在浏览器中添加附件。 |
| 电脑上的任务调度器（launchd、systemd、cron 或任务计划程序） | `job-agent schedule install` | 不向外发送数据。只在本机添加一条定时启动 agent 的任务。 |
| GitHub（raw.githubusercontent.com）和 npm（通过 npx） | 仅在运行安装程序时 | 不发送个人信息，只下载 job-agent。 |

搜索职位样本时不会上传任何本地文件，包括你的 `knowledge/` 文件夹、报告和故事。使用 `job-apply` 填写申请表时，即使在本地模式下，agent 也可能会将你选定的简历和求职信上传到雇主的申请表中。你的 AI 服务商能看到 agent 读取的内容，具体以该服务商的条款为准。有关模型处理和联系人搜索的详情，请参阅[英文版说明](README.md#data-and-services)。

## 不会做什么

- 不编造你的任何经历。`job-agent facts` 会列出草稿里那些在你的资料中查不到的数字、日期、公司和技能。
- 不违背你对"谁来提交"的设置：连接 TrueInterview 时默认由 agent 提交（不超过每日上限），你可以改成停在提交按钮前等你；本地模式默认停下，由你来点。
- 不发邮件，不联系任何人：只起草，发送由你来。
- 不替你登录、不注册账号、不碰密码，也不输入短信或邮件验证码。
- 不回答身份类自愿披露问题：除非你另有说明，一律选表单里的"不愿透露"。

自动填表需要 agent 带浏览器工具，各 agent 的一行配置见 [`docs/browser.md`](docs/browser.md)。没有浏览器工具时，会给你一份答案单，复制粘贴即可。

## 你的文件

都在 `~/job-agent/`：简历、偏好和你定的规则（`profile/`）、知识库（`knowledge/`）、关注的公司（`portals.yml`）、本地投递记录（`data/`）、岗位评估（`reports/`）、生成的简历、答案单和备考计划（`output/`，投递要上传的简历存在 `output/files/`）、每日运行的日志和总结（`runs/`）。

`knowledge/` 是越用越值钱的部分：以前的面试笔记、工作成果记录、绩效评价、朋友讲的团队情况。不管哪种模式，回答公司或你个人经历相关的问题前，agent 都会先搜这里。

## 许可

MIT。第三方声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
