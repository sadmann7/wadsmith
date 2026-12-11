import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const viewport = { width: 1280, height: 800 };
const dir = process.env.VIDEO_DIR;
const failures = [];
console.log(browser.version());
try {
  for (const renderer of ["columns", "webgl"]) {
    const page = await browser.newPage({
      viewport,
      colorScheme: "dark",
      recordVideo: dir ? { dir, size: viewport } : undefined,
    });
    page.setDefaultTimeout(15000);
    if (dir) await page.screencast.showActions();
    await page.addInitScript((kind) => {
      localStorage.setItem("wadsmith:scene-renderer", kind);
      // WebGL otherwise discards the drawing buffer after compositing.
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        return getContext.call(
          this,
          type,
          type === "webgl2"
            ? { ...options, preserveDrawingBuffer: true }
            : options,
        );
      };
    }, renderer);
    await page.goto(process.argv[2] ?? "http://localhost:3000");
    await page.getByText(/Add a map in MAP02/).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Courtyard");
    await page.getByRole("button", { name: "One room" }).click();
    await page.getByRole("button", { name: "Create map" }).click();
    await page.getByRole("radio", { name: "Split" }).click();
    const scene = page.locator("canvas.scene");
    await page.locator('canvas[data-renderer="' + renderer + '"]').waitFor();
    await page.getByRole("radio", { name: "Select rooms" }).click();
    await page.waitForTimeout(700);
    const map = page.locator('[aria-label="Top-down map"]');
    await page
      .locator(".map-camera")
      .dragTo(map, { targetPosition: { x: 72, y: 362 } });
    await map.click({ position: { x: 280, y: 360 } });
    const ceiling = page.getByRole("spinbutton", {
      name: "Ceiling",
      exact: true,
    });
    assert.equal(await ceiling.inputValue(), "128");
    await page.waitForTimeout(550);
    await scene.evaluate((canvas) => {
      const probe = document.createElement("canvas");
      probe.width = 32;
      probe.height = 32;
      const ctx = probe.getContext("2d", { willReadFrequently: true });
      window.framesRead = [];
      function sample() {
        ctx.drawImage(canvas, 0, 0, 32, 32);
        const pixels = ctx.getImageData(0, 0, 32, 32).data;
        // The sky and selection outline can stay lit during a blackout.
        function isBlack(from, to) {
          const rows = pixels.subarray(from * 32 * 4, to * 32 * 4);
          let total = 0;
          for (let i = 0; i < rows.length; i += 4)
            total += rows[i] + rows[i + 1] + rows[i + 2];
          return total < 5 * 3 * (rows.length / 4);
        }
        window.framesRead.push(
          isBlack(0, 32)
            ? "scene"
            : isBlack(0, 10)
              ? "ceiling"
              : isBlack(14, 16)
                ? "wall"
                : null,
        );
        requestAnimationFrame(sample);
      }
      sample();
    });
    for (const [role, name, value] of [
      ["spinbutton", "Ceiling", "256"],
      ["combobox", "Ceiling", "F_SKY1"],
      ["spinbutton", "Light level", "208"],
    ]) {
      const field = page.getByRole(role, { name, exact: true }).first();
      await field.click({ clickCount: 3 });
      await page.keyboard.type(value, { delay: 110 });
      await page.keyboard.press("Enter");
      await page.waitForTimeout(550);
      assert.equal(await field.inputValue(), value);
      const frames = await page.evaluate(() => window.framesRead.splice(0));
      const black = frames.filter(Boolean);
      console.log(
        renderer,
        value,
        frames.length,
        "frames,",
        black.length,
        "black",
      );
      assert.ok(frames.length > 1);
      if (black.length) failures.push({ renderer, value, black });
    }
    await page.close();
    if (dir) console.log(await page.video().path());
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
