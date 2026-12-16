# Coder-Harness

[English](README.md) | 中文

Coder-Harness（`cdh`）是开源 agent harness（智能体框架）。

它构建于**一切皆插件**的架构之上，由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)。

文档：[https://github.com/iFlip721/dk-coder-harness](https://github.com/iFlip721/dk-coder-harness)

## 开发者预览

Coder-Harness 处于 _开发者预览_ 阶段，正在快速迭代。**未来将出现破坏兼容性的变更。**

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

## 运行

### 使用 Docker 运行

安装带 Compose 插件的 Docker，然后在仓库检出中构建并启动 Web 镜像：

```sh
git clone https://github.com/iFlip721/dk-coder-harness.git
cd dk-coder-harness
mkdir -p workspace
DSH_CLIENT_COMMIT_HASH="$(git rev-parse HEAD)" docker compose up -d --build
docker compose logs web
```

日志会打印带令牌的 Web UI URL；请在本机打开，因为 `compose.yaml` 只在 `127.0.0.1` 上发布 3080 端口。`./workspace` 挂载到 `/workspace`，且必须可由 uid 10001 写入。其他设置见 `compose.yaml`。详见 [Web UI 指南](docs/user/guide/index.zh.md)。

<a id="run-from-source"></a>

### 从源码运行

如需从仓库源码运行：

```sh
git clone https://github.com/iFlip721/dk-coder-harness.git
cd dk-coder-harness
pnpm install
pnpm run build
pnpm cdh web
```

`pnpm run build` 会准备仓库产物。`pnpm cdh web` 会直接使用这些已构建产物，不会重新构建。

## 社区与支持

- 通过 [GitHub Discussions](https://github.com/iFlip721/dk-coder-harness/discussions) 提交反馈或 bug 报告。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
