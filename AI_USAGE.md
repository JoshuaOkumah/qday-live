# AI usage

Q-Day Live was built by one person (Joshua Okumah) with heavy help from AI. This page says exactly what the AI did, what Joshua did, and how the claims in the app were checked, so nobody has to take our word for them.

## Tools

| Tool | Used for |
|---|---|
| **Claude in chat** (claude.ai) | Planning: the three-act idea, the hackathon brief that became [`CLAUDE.md`](CLAUDE.md), design-system decisions, and working out what to ask at the QoreChain clinic. |
| **Claude Code** (in VS Code) | Most of the code, tests and docs, working in this repo under the rules in [`CLAUDE.md`](CLAUDE.md). Every commit it helped write carries a `Co-Authored-By: Claude` line; that is every commit in this repo. |

No AI image or video generators were used: the five pixel-art pieces are SVG grids written as code, and the screenshots are captures of the running app.

## What the AI did

- **Architecture:** the monorepo layout (web, server, ecc-lab, contracts), the server API, how Act 2 broadcasts a classic-only transaction and reports Diana's reply unchanged, and the Act 3 verify-then-record pipeline.
- **Code:** the tiny-curve ECDSA and baby-step giant-step key recovery (`packages/ecc-lab`), the Express server, the React screens and design-system components, `SurvivorRegistry.sol`, the survivor share card, and the Act 2 control-group script.
- **Tests:** unit tests (ecc-lab, server, survivor card), Hardhat contract tests, Playwright + axe end-to-end tests on laptop and phone sizes, and the daily live check in GitHub Actions.
- **Docs:** the README, [`docs/onchain-evidence.md`](docs/onchain-evidence.md), the UI-pass notes, and this file.
- **Video:** the script and shot list in [`docs/video-script.md`](docs/video-script.md). The recording itself is Joshua's.

## What Joshua did

- **Decisions:** the idea and the track, the scope and what to cut, the design system, the move from "drain" to "takeover" in Act 2, hosting (Vercel + Render), and sign-off on the wording on screen.
- **Review:** read the diffs and screenshots before each merge, and asked for changes when the copy or the proof was unclear.
- **Testing by hand:** ran every act on a laptop and on a phone, including Act 3 inside the QoreX in-app browser (the first real QoreX run, `F699BE1B…`, is his).
- **Chain setup:** created the Act 2 demo account, funded accounts from the Diana faucet, registered ML-DSA-87 keys, and set the server secrets on Render. Scripts that create keys write them to git-ignored files; keys and recovery codes were never printed in the terminal or pasted into a chat.
- **Spending:** approved every step that spent test QOR before it ran (contract deploy, EVM windows, the control-group funding and takeover).

## How the claims were checked

The AI wrote code that talks to the chain; it did not write the chain's answers.

- **Verbatim chain replies.** Every chain result in the app is Diana's reply: live, or a recorded run labelled with its time and hash. Every hash and response quoted in the README is copied from a real run into [`docs/onchain-evidence.md`](docs/onchain-evidence.md) and [`docs/evidence/*.json`](docs/evidence), and can be re-checked on the public REST API (`https://api-testnet.qore.host`) or the EVM RPC (`https://evm-testnet.qore.host`).
- **Honesty rules in code.** `CLAUDE.md` section 6 forbids faking a result. The UI only shows "refused", "protected" or "recorded" after the real response arrives, and the tests check that the error and refusal states are shown, not hidden.
- **Tests and CI.** `npm test`, the contract tests and the Playwright suite run on every push in [CI](.github/workflows/ci.yml). A [daily live check](.github/workflows/live-check.yml) runs against the deployed site and Diana.
- **Re-checked before submission.** The hashes in the README's evidence block were re-read from Diana's REST API and EVM RPC on 30 Nov 2026: the included transactions returned code 0 / status 1 at the listed blocks, and the refused ones return "not found", because Diana refused them before any block.
