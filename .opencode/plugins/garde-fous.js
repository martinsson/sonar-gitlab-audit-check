// The repository's guard rails for OpenCode; .claude/settings.json does the same for Claude Code.
// At startup: install the git hooks, so the pre-push hook runs ./verify in this clone or worktree
// even if ./verify never ran here. Before each shell command: refuse --no-verify.
export const GardeFous = async ({ $, worktree, directory }) => {
  const hooks = await $`bash ./verify --install-hooks`.cwd(worktree ?? directory).quiet().nothrow();
  if (hooks.exitCode !== 0) console.error(`git hooks not installed: ${hooks.stderr.toString()}`);
  return {
    "tool.execute.before": async (input, output) => {
      if (input.tool === "bash" && String(output.args?.command ?? "").includes("--no-verify")) {
        throw new Error("--no-verify est refusé dans ce dépôt : ./verify doit passer avant tout push (AGENTS.md).");
      }
    },
  };
};
