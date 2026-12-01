# Watch your QoreChain accounts in CI

`check:wallets` asks QoreChain's Diana testnet whether each `qor1` account has its post-quantum second lock (an ML-DSA-87 key) registered. It is read-only and keyless: it never signs or sends anything, and it needs no server, only Diana's public REST API.

It exits with **1 if any account is at risk** (public key on chain, no second lock registered), so a scheduled workflow fails and notifies you. It exits with 2 if an address couldn't be checked, and 0 otherwise.

## 1 · List the accounts

Add `qday-accounts.txt` to your repository, one address per line:

```text
# treasury
qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s
# ops hot wallet
qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
```

## 2 · Add the workflow

Save as `.github/workflows/qorechain-accounts.yml`:

```yaml
name: QoreChain accounts

on:
  schedule:
    - cron: "0 7 * * *" # every day, 07:00 UTC
  workflow_dispatch:

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4 # your repo, for qday-accounts.txt
      - uses: actions/checkout@v4 # the checker
        with:
          repository: JoshuaOkumah/qday-live
          path: qday-live
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
        working-directory: qday-live
      - name: Check every account has its second lock
        working-directory: qday-live
        run: npm run check:wallets --silent -- --file ../qday-accounts.txt
```

The job fails when an account is at risk. GitHub then emails whoever is watching the workflow.

To keep a machine-readable record, add `--json` and save the output as an artifact:

```yaml
      - name: Check (JSON)
        working-directory: qday-live
        run: npm run check:wallets --silent -- --file ../qday-accounts.txt --json > ../wallet-check.json
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: wallet-check
          path: wallet-check.json
```

## What the verdicts mean

| Verdict | Exit | Meaning |
|---|---|---|
| protected | 0 | A post-quantum (ML-DSA-87) key is registered for the account. Diana can't say whose key it is: if you didn't register it, someone else did. |
| at risk | **1** | The public key is on chain and no second lock is registered. Anyone holding the account's classic key could register their own second lock and take the account over. Fix: register yours in QoreX. |
| not signed yet | 0 | The account exists but has never signed, so its public key isn't on chain and no second lock is registered. |
| unknown | 0 | Diana has no record of the address. |
| not checked | 2 | Not a `qor1` address, or Diana didn't answer. No verdict is guessed. |

Testnet only (Diana, `qorechain-diana`). Pin the checker to a commit (`ref:` on the second checkout) if you want the wording to stay fixed.
