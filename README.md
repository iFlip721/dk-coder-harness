# Coder-Harness

English | [中文](README.zh.md)

Coder-Harness (`cdh`) is an open-source agent harness.

It is built on an **everything-is-a-plugin** architecture and powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Documentation: [https://github.com/iFlip721/dk-coder-harness](https://github.com/iFlip721/dk-coder-harness)

## Developer preview

Coder-Harness is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

## Run

### Run with Docker

Install Docker with the Compose plugin, then build and start the Web image from a checkout:

```sh
git clone https://github.com/iFlip721/dk-coder-harness.git
cd dk-coder-harness
mkdir -p workspace
DSH_CLIENT_COMMIT_HASH="$(git rev-parse HEAD)" docker compose up -d --build
docker compose logs web
```

The log prints the tokenized Web UI URL; open it on this machine, because `compose.yaml` publishes port 3080 on `127.0.0.1` only. `./workspace` is mounted at `/workspace` and must be writable by uid 10001. `compose.yaml` lists the other settings. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/iFlip721/dk-coder-harness.git
cd dk-coder-harness
pnpm install
pnpm run build
pnpm cdh web
```

`pnpm run build` prepares the repository artifacts. `pnpm cdh web` uses those built artifacts without rebuilding.

## Community and support

- Submit feedback or bug reports through [GitHub Discussions](https://github.com/iFlip721/dk-coder-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

For agents, follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
