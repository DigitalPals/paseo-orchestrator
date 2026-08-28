# Paseo Orchestrator

Paseo Orchestrator is a trusted local [Paseo](https://paseo.sh) plugin that adds a dedicated orchestration launcher to the sidebar. It creates a fresh workspace with a user-selected planning agent, implementation agent, model, mode, and reasoning effort. The planner stays in charge, delegates only after approval, and independently reviews the result.

## Install

Use a current Paseo release, then enable plugins under **Settings → Plugins** on the target host. Install the repository with:

```bash
paseo plugin add DigitalPals/paseo-orchestrator
paseo plugin ls
```

If `plugin add` is unavailable, update Paseo first. See the [Paseo plugin documentation](https://paseo.sh/docs/plugins) for host-specific and local-directory installation options.

To apply future releases:

```bash
paseo plugin update paseo-orchestrator
```

## Use

Open **Paseo Orchestrator** in the sidebar, select a registered project, choose **Chat** or **Plan**, configure both agents, and select **Create workspace and start**. The launcher validates both configurations before creating anything and archives an empty workspace if startup fails.

## Development

```bash
npm ci
npm test
npm run typecheck
paseo plugin install "$PWD"
```

After source changes, run `paseo plugin reload paseo-orchestrator`.

> [!WARNING]
> Paseo plugins are trusted code. This plugin's backend runs unsandboxed on the daemon host and may access local projects and start agents. Review the source before installing it.
