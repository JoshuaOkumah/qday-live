# UI clarity pass: before / after

Same four screens, phone (Pixel 7) and laptop (1280 px), same real recorded data
(Diana's Act 2 refusal `E5B544E4…`, the first QoreX run `F699BE1B…`). Regenerate with
`PHASE=after npx playwright test -c e2e/ui-shots/config.ts`.

| Screen | Before | After |
|---|---|---|
| Opening | [phone](before/0-intro-phone.png) · [laptop](before/0-intro-laptop.png) | [phone](after/0-intro-phone.png) · [laptop](after/0-intro-laptop.png) |
| Act 1 (drained) | [phone](before/1-act1-drained-phone.png) · [laptop](before/1-act1-drained-laptop.png) | [phone](after/1-act1-drained-phone.png) · [laptop](after/1-act1-drained-laptop.png) |
| Act 2 (refused) | [phone](before/2-act2-refused-phone.png) · [laptop](before/2-act2-refused-laptop.png) | [phone](after/2-act2-refused-phone.png) · [laptop](after/2-act2-refused-laptop.png) |
| Act 3 (protected) | [phone](before/3-act3-protected-phone.png) · [laptop](before/3-act3-protected-laptop.png) | [phone](after/3-act3-protected-phone.png) · [laptop](after/3-act3-protected-laptop.png) |
