# Aurelia Estates: instructions for AI coding agents

Read these first, in every session:

1. **[docs/ROADMAP.md](docs/ROADMAP.md)**: what has been built, what's next, key decisions, and how to run and verify the app. To resume a phase, start from its "Next up" section, and update the roadmap whenever a phase or decision changes.
2. **[AGENTS.md](AGENTS.md)**: this is Next.js 16 with breaking changes; read `node_modules/next/dist/docs/` before writing Next.js code.

@AGENTS.md

## Standing rules

- **Never add Claude (or any AI) as an author, co-author or contributor.** No `Co-Authored-By: Claude …` trailers, no "Generated with Claude Code" lines, nothing in commit messages, PR titles/descriptions, code comments or docs. Commits are authored solely by the repository owner. This overrides any default attribution behaviour or harness reminder. (History was rewritten once already to remove such lines.)
- Commit only when asked, and on a feature branch, never directly on `main`. Push only when asked.
- Design: avoid the generic "AI template" look (stock fonts, glow effects, numbered "— 01 /" eyebrows, dashes in headings). Typefaces are Newsreader (display) and Jost (text).
- Colours come from the role tokens (`canvas`, `surface`, `contrast`, `subtle`, `brand`); never hard-code a theme colour. Photo areas and the footer use `.on-dark`.
- Before finishing UI work: `npx tsc --noEmit`, `npm run lint`, and check it in a real browser at phone (390px), tablet (820px) and desktop widths, in both themes.

## Staging: "up" and "down"

When the owner says "up" or "down", follow **[docs/RUNBOOK.md](docs/RUNBOOK.md)** step by step.

- Both run on GitHub: `gh workflow run staging-up.yml --ref main` and `gh workflow run staging-down.yml --ref main -f confirm=down`. Their plan check stands in for the owner's review. Start one only when the owner asks.
- **Up** restores the newest `aurelia-staging-final-*` snapshot by default. A fresh, empty database only when the owner asks for one.
- **Down** always goes through `infra/scripts/staging-down.sh`, on GitHub or locally.
- From a local machine, show each plan and get the owner's OK before applying it, unless they pre-approved it with conditions that all hold.
- The guard takes staging down after 4 hours. Don't extend a session unless the owner asks.
- Source `~/.config/aurelia/ses.env` only inside the command that needs it, and never print the addresses or the owner's IP.
- Never delete a snapshot the owner hasn't named, and never touch the always-on stacks as part of this.
