const puppeteer = require("puppeteer");
const fs = require("fs");
const path = require("path");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function addOneDay(dateStr) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + 1);
  return d.toISOString().split("T")[0];
}

(async () => {
  const browser = await puppeteer.launch({
  headless: false,
  executablePath:
    process.platform === "win32"
      ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
      : "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--start-maximized"],
  defaultViewport: null,
});


  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  try {
    console.log("Navigating to Moneycontrol Earnings Calendar...");
    await page.goto("https://www.moneycontrol.com/earnings-calendar/", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });

    // Close popup if exists
    try {
      await page.waitForSelector("div#wzrk-cancel", { timeout: 5000 });
      await page.click("div#wzrk-cancel");
      console.log("Closed popup.");
    } catch {
      console.log("No popup found.");
    }

    // Allow site scripts to load
    await delay(4000);

    // Click on Today tab
    const todaySelector = "#Today-tab > h3 > a";
    await page.waitForSelector(todaySelector, { timeout: 15000 });
    await page.click(todaySelector);
    console.log("Clicked on Today tab... waiting for data...");

    await page.waitForSelector("#T-tbody tr, tbody tr.tableData", { timeout: 30000 });

    // ---------------------------------------------
    // ✅ SCROLL LOOP: Keep scrolling until all data loads
    // ---------------------------------------------
    let prevCount = 0;
    let sameCountRepeats = 0;

    while (true) {
      const currentCount = await page.$$eval("#T-tbody tr, tbody tr.tableData", rows => rows.length);
      console.log(`Loaded ${currentCount} companies so far...`);

      if (currentCount === prevCount) {
        sameCountRepeats++;
      } else {
        sameCountRepeats = 0;
        prevCount = currentCount;
      }

      if (sameCountRepeats >= 3) break; // Stop after 3 checks with no new rows

      await page.evaluate(() => window.scrollBy(0, window.innerHeight * 3));
      await delay(2000);
    }

    console.log("✅ All companies loaded. Extracting data...");

    // ---------------------------------------------
    // ✅ Extract all loaded data
    // ---------------------------------------------
    const data = await page.evaluate(() => {
      const rows = document.querySelectorAll("#T-tbody tr, tbody tr.tableData");
      const results = [];
      rows.forEach((row) => {
        const companyEl = row.querySelector("td.eventName a");
        const dateInput = row.querySelector("input.inpt_check_box");
        if (companyEl && dateInput) {
          const company = companyEl.textContent.trim();
          const onChangeAttr = dateInput.getAttribute("onchange");
          const date = onChangeAttr
            ? onChangeAttr.split(",")[1].replace(/'/g, "").trim()
            : "";
          results.push({ company, earnings_date: date });
        }
      });
      return results;
    });

    if (data.length === 0) console.warn("⚠️ No company data found for Today.");

    const finalData = data.map(item => ({
      company: item.company,
      earnings_date: item.earnings_date,
      scheduled_date: addOneDay(item.earnings_date),
    }));

    const outputDir = path.join(__dirname, "ScrapedData");
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir);
    const outputPath = path.join(outputDir, `moneycontrol_${Date.now()}.json`);
    fs.writeFileSync(outputPath, JSON.stringify(finalData, null, 2), "utf-8");

    console.log(`✅ Scraping complete. ${finalData.length} entries found.`);
    console.log(`📁 Saved to: ${outputPath}`);

    console.log(JSON.stringify(finalData, null, 2));

    await browser.close();
  } catch (err) {
    console.error("❌ Error during scraping:", err.message);
    await browser.close();
    process.exit(1);
  }
})();
