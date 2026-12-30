---
description: "按**调用者是谁**准入，而不是按调用者声称什么准入。"
kind: "package-reference"
---

# @astra-lab-group/astra-dsh-access

[English](README.md) | 中文

## 概述

按**调用者是谁**准入，而不是按调用者声称什么准入。

一个面向 `connection` 载体的 DSH 插件。它补足 harness 自己的闸门——用启动令牌换取签名 cookie——让机器无需浏览器往返即可触达表面，而摸到端口的陌生人一无所获。

## 目录

- 为什么
- 两个范围
- 安装
- 配置
- 验证
- 范围与限制
- 许可证
- 人类登录
- 配置
- 两条硬约束

## 为什么

DSH 原生闸门没有回环豁免：每个调用者都需要 cookie，而 cookie 要打开一次令牌 URL 才能拿到。这对浏览器是对的，对一支想要无人点击 URL 的机器访问的舰队就别扭了。

显而易见的捷径——"把本地与受信主机当作已认证"——正是这里曾经出错的地方。一个身处此角色的插件从 **`Host` 请求头**（由调用者书写）判定本地性。从另一台机器发来 `Host: 127.0.0.1` 就足以打开整个表面：WebUI、API，以及同一端口上的任何插件路由。

本插件从 **TCP 对端地址**（`req.socket.remoteAddress`）判定本地性，从 **`Authorization: *** key** 判定身份。别无其他。

## 两个范围

| 调用者 | 准入身份 |
|:--|:--|
| 回环套接字 | 完全——无需凭据 |
| 出示舰队密钥的远程套接字 | 完全 |
| 其余 | 普通——回落到 DSH 原生 cookie 闸门 |

这里的"完全"指载体不再发问；它不绕过宿主随后施加的任何授权。对端主体及其策略不变——在当前 DSH 中只有非所有者种类（liveshare 观察者）受限，所有者从不被检查。

## 安装

```bash
dsh plugin --profile web add 'file:/path/to/astra-dsh-access'
```

然后经环境提供密钥，**绝不**写进配置文件：

```bash
printf 'ACCESS_GATE_KEY=%s\n' "$(openssl rand -hex 32)" >> ~/.dsh/iris.env   # chmod 600
```

重启服务，然后用行为而非日志行确认——载体的 logger 未必接入宿主的 journal：

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9901/    # 200, admitted as loopback
curl -s -o /dev/null -w '%{http_code}\n' http://<host>:9901/       # 401, no credential
```

## 配置

```yaml
- id: astra-access-gate
  name: '@astra-lab-group/astra-dsh-access'
  config:
    keyEnv: ACCESS_GATE_KEY   # variable name; the value stays in the environment
    keys: []                  # inline keys, for tests only
    allowLoopback: true       # false = loopback also needs the key
```

未配置密钥意味着 bearer 路径惰性：回环仍被准入（除非 `allowLoopback: false`），远程调用者被 401 拒绝。

## 验证

```bash
# loopback: admitted
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9901/            # 200

# remote, no credential: refused — including a forged Host
curl -s -o /dev/null -w '%{http_code}\n' http://<host>:9901/               # 401
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: 127.0.0.1' http://<host>:9901/   # 401

# remote with the key: admitted
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $KEY" http://<host>:9901/  # 200
```

第三行是真正要紧的回归测试：伪造的 `Host` 绝不能扩大访问。

## 范围与限制

- 它闸的是**载体**（浏览器入口与 API 请求），不是插件路由。自己提供 HTTP 表面的插件必须自行授权自己的调用者——已安装的插件必须自身安全，那份责任不属于共享闸门。
- 它不决定被准入的调用者可以做什么。那仍归宿主的访问模型。
- 移除插件即恢复原装 DSH 行为：它包载体的准入点（`requestRejection`、`authorizeIndex`、`admit`、`admitConnection`），在认不出调用者时原样委派。

## 许可证

AGPL-3.0-or-later。

## 人类登录

`GET /login` 提供表单；`POST /login` 对照 `~/.dsh/web-users.json` 核验用户名与口令，成功后把浏览器重定向到让 DSH 铸造自己签名会话 cookie 的 URL。插件从不自己签 cookie：启动令牌来自 `ctx.connection.authenticatedUrl(origin)`，其中 `origin` 由请求自己的套接字与监听端口构成，绝不来自某个头。

这买到什么，又付出什么：

- **cookie 比重启活得久。** 签名密钥在 DSH home 中持久，只有启动令牌是每进程的。登录过一次的浏览器在重启后保持登录，不必再去找令牌 URL。
- **一人一份凭据，而非一机一份。** 账户存储以用户名为键，同一个人在任何设备上都用同一口令。
- **账户存储只持 scrypt 记录。** `scripts/mint-user.mjs` 从 stdin 读口令并打印记录；明文永不落盘、不进 git、不进本仓库。
- **失败不可分辨。** 未知用户、口令错误、账户停用与被限流的调用者都以同一状态码回答同一句话，表单无法被用来枚举账户。限流按 `(套接字对端, 用户名)`——十次失败、六十秒——且从不声明。

### 配置

| 键 | 默认 | 含义 |
|:--|:--|:--|
| `login.enabled` | `false` | 是否提供 `GET/POST /login` |
| `login.usersFile` | `~/.dsh/web-users.json` | 账户存储，权限 600 |
| `login.usersFileEnv` | — | 覆盖路径的环境变量名 |
| `login.maxFailures` | `10` | 锁定前的失败次数，按对端与用户名 |
| `login.lockoutSeconds` | `60` | 锁定持续多久 |
| `login.passwordless` | `false` | **可达即所有者** —— 见下 |

`login.passwordless: true` 把会话交给任何能触达 `/login` 的调用者，完全不要凭据。它与已删除的 `auth-exempt` 插件是同一个洞：可达性变成授权，那张网络上的浏览器可以被引导去驱动宿主。它为一个刻意的、临时的"这台机器是演示"状态而存在，绝不能一直开着。

### 两条硬约束

1. **按套接字判定，绝不按头。** 准入使用 `req.socket.remoteAddress` 与 `Authorization` 头。读取 `Host` 或 `X-Forwarded-*` 会让调用者自选权限——正是让 `Host: 127.0.0.1` 打开整个表面的那个 bug。
2. **代理与回环特权不能同时开。** 若监听器前面坐着一个转发器，把它指向具体的绑定地址，而不是 `127.0.0.1`。否则每个经代理的调用者都以回环身份到达并继承所有者范围。有代理在场时，信任边界属于最外层监听器，那里的对端集合仍可被限制。

## 开发备注

在本仓库中开发：`pnpm run build` 完成构建，`pnpm run test` 运行测试套件。

## 模型体验

无，因为载体闸门在任何请求抵达会话之前就认证了 HTTP 调用者。

#### KV Cache 效应

它不发起模型请求，也不改写任何会话内容；被准入的流量行为与没有闸门时完全一致。


## 已知限制与延后工作

- **仅限载体范围** — 插件路由自行授权，所以安装本闸门并不保护插件自己的 HTTP 表面。
- **密钥分发靠人工** — bearer 密钥经环境送达机器，那不归本包管理。
