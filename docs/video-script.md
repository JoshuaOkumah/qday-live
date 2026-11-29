# Video script (≤ 3:00)

Timings follow CLAUDE.md §12: 0:00 problem · 0:20 Act 1 · 1:00 Act 2 with a real hash · 1:50 Act 3 with QoreX · 2:40 why it matters + link. About 400 spoken words: roughly 2:40 at a calm pace, leaving room for pauses.

## Before you record

- **Wake the server first.** Open https://qday-live.vercel.app and wait about a minute (the free Render server sleeps when idle). Then reload, so the recording starts on a warm server.
- QoreX: switched to **testnet**, has test QOR, post-quantum key registered. Do one practice run of Act 3 off camera.
- Browser at 1280×800 or so, zoom 100–110%, no other tabs or bookmarks bar, notifications off.
- On each act, click **show all** in the guide box so you aren't waiting on lines while you talk.
- Act 2 reuses a result for 60 s. Don't run it off camera right before the take, or the box will say "recent real result" instead of "live · just now".

---

## 0:00–0:20 · The problem

**Screen:** the first screen (the two vaults). Hold still.

> Most crypto wallets have one lock: an elliptic-curve signature. Your public key is visible on-chain, and a large enough quantum computer running Shor's algorithm could work backwards from it to your private key. QoreChain adds a second, post-quantum lock. But you can't see a second lock, so I built Q-Day Live to make it visible.

**Click:** start.

## 0:20–1:00 · Act 1 · break

**Click:** create wallet → attack: recover the key → (while it runs, point at the key tiles) → sign forged transfers.

> Act 1 runs entirely in your browser. This is a real wallet, with real ECDSA signatures, on a deliberately tiny curve. Your address is public, so the attacker starts there and searches for the private key: baby-step giant-step. Every number on screen is the real search.
>
> Found it. It matches the owner's key exactly. Now the attacker signs transfers, and the ledger accepts every one, because each signature is valid. A tampered one is refused, so the ledger is checking. It just can't tell the attacker from the owner.
>
> And this caption matters: a laptop can only do this because the key is tiny. At real size, it takes a quantum computer.

**Point at:** the caption, then the drained ×0. **Click:** next: try it on qorechain.

## 1:00–1:50 · Act 2 · try it on QoreChain (real hash)

**Screen:** Act 2, two vaults.

> Act 2 takes the thief to QoreChain's real Diana testnet. Here a transfer needs a second, post-quantum signature, so the classic key alone can't move money. The thief's real move is to put their own post-quantum key in lock 2 and take the account. Our server plays a thief who already has the classic key to two accounts: the right one registered its ML-DSA-87 key, the left one never did.

**Click:** attack: swap lock 2 using lock 1 only. Wait for the reply (a few seconds).

> Right: Diana's answer, word for word: code 234, "PQC key maintenance from a keyed account needs the hybrid signature". The classic signature was valid, and it wasn't enough. That refusal comes from the chain, not from my code. Left, a recorded run on an account with no second lock: the same move went through, code 0, and the real owner is locked out. Without a second lock, the thief adds theirs. With one, they can't.

**Point at:** the right raw_log line and the lime "lock 2 · held" pill, then the left vault's orange "thief's key" lock and its tx hash. **Click:** next: protect yourself.

## 1:50–2:40 · Act 3 · protect yourself (QoreX)

**Click:** connect qorex → approve in QoreX → send 1 uqor to myself → approve in QoreX.

> Act 3 is for you. Connect QoreX, QoreChain's wallet, and send one uqor to yourself. QoreX signs it twice: with the classic key and with a post-quantum one.
>
> Then my server reads the transaction back from the chain and checks six things: it's in a block, the post-quantum signature is there, it verifies against my registered key, the security tier is pqc, the memo belongs to this visit, and it really is one uqor to myself. All six pass, so it says protected, and only then.
>
> Finally the server records me in a SurvivorRegistry contract on QoreChain's EVM. "Recorded" only appears after the receipt.

**Point at:** the six ticks, the "survived q-day" badge, then the "recorded" survivor panel.

## 2:40–3:00 · Why it matters + link

**Screen:** stay on the survived screen, or switch to the README with the cover image.

> Q-Day isn't here yet, but on-chain public keys are permanent. QoreChain's answer is a second signature that Shor's algorithm doesn't break, and now you can watch it hold. Try it yourself at qday-live.vercel.app. Every hash is in the README.

**End card (2 s):** `qday-live.vercel.app` · `#BuildBeforeQDay`

---

## Words to avoid (honesty rules)

- Not "we broke a real key". Say "a tiny key", "a toy curve".
- Not "unbreakable" or "quantum-proof". Say "a post-quantum signature that Shor's algorithm doesn't break".
- Don't claim a result before it's on screen.

## If something goes wrong on camera

- Act 2 shows "waking our server…": that's the free server waking. Keep talking over it; the labelled past run on the right is real. Or cut and re-record after it's warm.
- QoreX declines or errors: the screen says what happened. Retry, or record Act 3 separately and splice it in.
