import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// The landing page's demo video loads YouTube only after "play" (YouTube is stubbed here).

test("demo video: thumbnail first, the youtube-nocookie player only after play", async ({ page }) => {
  const youtube: string[] = [];
  await page.route("**/api/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route(/youtube|ytimg|googlevideo/, (r) => {
    youtube.push(r.request().url());
    return r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>stub player</title>" });
  });
  await page.goto("/");

  const play = page.getByRole("button", { name: /play the demo video, 2:40/ });
  await play.scrollIntoViewIfNeeded();
  await expect(play).toBeVisible();
  await expect(page.locator(".video img")).toHaveAttribute("src", "/demo-video.jpg");
  await expect(page.locator(".video iframe")).toHaveCount(0);
  expect(youtube).toEqual([]);

  const { violations } = await new AxeBuilder({ page }).include(".video").analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  await play.press("Enter");
  const frame = page.locator(".video iframe");
  await expect(frame).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/tggwMlziRWY?autoplay=1&rel=0");
  await expect(frame).toHaveAttribute("title", "Q-Day Live demo video (2:40)");
  await expect(frame).toBeFocused();
  await expect.poll(() => youtube.length).toBeGreaterThan(0);

  // The footer links to the video too (the placeholder is gone).
  await expect(page.getByRole("link", { name: "demo video (2:40)" })).toHaveAttribute("href", "https://youtu.be/tggwMlziRWY");
  await expect(page.getByText("coming soon")).toHaveCount(0);
});
