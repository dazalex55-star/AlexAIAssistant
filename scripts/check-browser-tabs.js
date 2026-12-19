// Interactive Windows smoke check. Only operate on this process's temporary
// Chrome profile and only while its synthetic pages have foreground focus.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { setTimeout: wait } = require("node:timers/promises");
if (!process.versions.electron)
  require("koffi")
    .load("user32.dll")
    .func("void *SetThreadDpiAwarenessContext(intptr_t)")(-4);
const driver = require("../app/native");
const owner = require("koffi")
  .load("user32.dll")
  .func("uint32_t GetWindowThreadProcessId(void *, _Out_ uint32_t *)");
async function smoke(count, voice) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "JiwaTabs-"));
  const prefix = path.basename(profile);
  const pages = Array.from({ length: count }, (_, i) => {
    const file = path.join(profile, String(i) + ".html");
    fs.writeFileSync(
      file,
      "<title>" +
        prefix +
        "-" +
        i +
        "</title><h1>Jiwa isolated test</h1><div role='tablist'><div role='tab'><button>Close</button></div></div>",
    );
    return pathToFileURL(file).href;
  });
  const chrome = spawn(
    path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
    [
      "--user-data-dir=" + profile,
      "--no-first-run",
      "--disable-sync",
      "--disable-background-networking",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-component-update",
      ...pages,
    ],
    { stdio: "ignore" },
  );
  const reader = require("../app/controls/windows").tabReader();
  function focused() {
    const pid = [0];
    return (
      owner(driver.active(), pid) &&
      pid[0] === chrome.pid &&
      chrome.exitCode === null
    );
  }
  try {
    console.log(prefix);
    reader.prepare();
    for (let i = 0; i < 300 && !focused(); i++) await wait(150);
    await wait(950);
    if (!focused()) throw Error("Test window not focused");
    console.time("read");
    const view = await reader.read();
    console.timeEnd("read");
    const assert = require("node:assert/strict");
    assert.equal(view?.tabs.length, pages.length);
    assert.ok(view.tabs.every((t) => t.name.includes(prefix)));
    const { closeTabs } = require("../app/browser-tabs");
    const check = () =>
      assert.ok(focused() && !driver.typing(), "Test window no longer active");
    const handle = driver.active();
    const context = {
      windowClosed: () => !driver.isWindow(handle),
      reader: {
        read: async (...args) => {
          const v = await reader.read(...args);
          assert.ok(v?.tabs.every((t) => t.name.includes(prefix)));
          return v;
        },
      },
      check,
      move: ([x, y]) => {
        check();
        driver.move({ x, y });
      },
      click: ([x, y]) => {
        check();
        driver.click({ x, y }, "left", 1);
      },
    };
    let expected = pages.length;
    for (const text of ["current", "index:2", "count:2", "others", "all"]) {
      check();
      const before = await reader.read();
      const active = before.tabs.find((t) => t.selected);
      const wanted = text === "index:2" ? before.tabs[1] : active;
      console.time(text);
      const result = voice
        ? await voice(text, check)
        : await closeTabs({ text }, context);
      console.timeEnd(text);
      console.log(result);
      if (text === "all") {
        assert.equal(context.windowClosed(), true);
        break;
      }
      expected =
        text === "others" ? 1 : expected - (text === "count:2" ? 2 : 1);
      check();
      const after = await reader.read();
      assert.equal(after.tabs.length, expected);
      assert.equal(
        after.tabs.some((t) => t.name === wanted.name),
        text === "others",
      );
    }
  } finally {
    reader.stop();
    if (chrome.exitCode === null) chrome.kill();
    await wait(600);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
module.exports = smoke;
if (require.main === module)
  smoke(Number(process.argv[2]) || 6).catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
