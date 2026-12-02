# AI usage

I built Q-Day Live: the idea, the design and the decisions are mine. I used AI as my assistant and to write code. This page sets out what I did, what the AI helped with, and how I checked the claims in the app, so nobody has to take my word for them.

## What I did

- **The idea and the story:** I chose the Quantum Pass track and came up with Q-Day Live: break a wallet, watch QoreChain stop the thief, then protect your own, in about two minutes.
- **Design and direction:** I set the "Retro Vault Arcade" look, the three-act flow, the honesty rules, the scope and what to cut. I wrote the project brief ([`CLAUDE.md`](CLAUDE.md)) that the AI worked from.
- **Product decisions:** I reshaped Act 2 around the takeover ("without a second lock, the thief adds theirs; with one, they can't"), and added the control group, the "is my wallet protected?" check, the survivor share card and the daily live check. I chose the hosting (Vercel + Render).
- **Review:** I read every diff and screenshot before it was merged, and sent work back when the copy, the design or the proof wasn't right.
- **Testing by hand:** I ran every act on a laptop and on a phone, including Act 3 inside the QoreX in-app browser. The first real QoreX run, `F699BE1B…`, is mine.
- **Chain setup:** I created the Act 2 demo account, funded accounts from the Diana faucet, registered ML-DSA-87 keys, and set the server secrets on Render. Keys and recovery codes were never printed in the terminal or pasted into a chat.
- **Spending:** I approved every step that spent test QOR before it ran (contract deploy, EVM windows, the control-group funding and takeover).
- **Video:** I directed and reviewed the demo video (https://youtu.be/tggwMlziRWY); Claude built it in Remotion, with an open-source narration voice (Kokoro).

## How I used AI

| Tool                           | Role                                                                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude in chat** (claude.ai) | My assistant: a sounding board for planning, help drafting the brief, and preparing my questions for the QoreChain clinic.                                                      |
| **Claude Code** (in VS Code)   | My coder: it wrote code, tests and docs to my instructions, inside the rules of [`CLAUDE.md`](CLAUDE.md). Every commit it helped write carries a `Co-Authored-By: Claude` line. |

I used Claude Code to write these, each to my spec and after my review:

- **Code:** the tiny-curve ECDSA and key recovery (`packages/ecc-lab`), the Express server, the React screens and components, `SurvivorRegistry.sol` and `SurvivorRegistryV2.sol` (which verifies the survivor's ML-DSA-87 signature on chain), the share card, the Act 2 control-group script, the `check:wallets` CLI and the `verify:evidence` checker.
- **Tests:** unit tests, Hardhat contract tests, Playwright + axe end-to-end tests on laptop and phone sizes, and the daily live check.
- **Docs:** drafts of the README, [`docs/onchain-evidence.md`](docs/onchain-evidence.md), the video script ([`docs/video-script.md`](docs/video-script.md)) and this page, which I edited and approved.

I didn't use any AI image or video generators: the pixel art is SVG written as code, the video is rendered from code in Remotion, and the screenshots are captures of the running app. The one generative model in the media is the narration voice: Kokoro, an open-source text-to-speech model.

## How I checked the claims

The AI wrote code that talks to the chain; it didn't write the chain's answers.

- **Verbatim chain replies.** Every chain result in the app is Diana's reply: live, or a recorded run labelled with its time and hash. Every hash and response quoted in the README is copied from a real run into [`docs/onchain-evidence.md`](docs/onchain-evidence.md) and [`docs/evidence/*.json`](docs/evidence). Anyone can re-check them on the public REST API (`https://api-testnet.qore.host`) or the EVM RPC (`https://evm-testnet.qore.host`).
- **Honesty rules in code.** Section 6 of `CLAUDE.md` forbids faking a result. The UI only shows "refused", "protected" or "recorded" after the real response arrives, and the tests check that error and refusal states are shown, not hidden.
- **Tests and CI.** `npm test`, the contract tests and the Playwright suite run on every push in [CI](.github/workflows/ci.yml). A [daily live check](.github/workflows/live-check.yml) runs against the deployed site and Diana.
- **Re-checked before submission.** On 30 Nov 2026 I re-read the hashes in the README's evidence block from Diana's REST API and EVM RPC. The included transactions returned code 0 / status 1 at the listed blocks. The refused ones return "not found", because Diana refused them before any block.
