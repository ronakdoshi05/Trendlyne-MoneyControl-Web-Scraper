const puppeteer = require("puppeteer");

(async () => {
  try {
    const companyUrl = process.argv[2];
    const dataType = (process.argv[3] || "Consolidated").trim(); // Consolidated / Standalone

    if (!companyUrl) {
      console.error("❌ No URL provided.");
      process.exit(1);
    }

    console.log(`Navigating to: ${companyUrl}`);
    console.log(`📘 Data type requested: ${dataType}`);

    const browser = await puppeteer.launch({
      headless: false,
      defaultViewport: null,
      args: ["--start-maximized"],
      slowMo: 50,
    });

    const page = await browser.newPage();
    await page.goto(companyUrl, { waitUntil: "domcontentloaded", timeout: 0 });
    const delay = (ms) => new Promise((res) => setTimeout(res, ms));

    // --- Step 1: Click Data Type (Consolidated or Standalone) ---
    try {
      await page.waitForSelector("span.tl__btn--2_iWC", { visible: true, timeout: 10000 });
      const buttons = await page.$$("span.tl__btn--2_iWC");
      let clicked = false;

      for (const btn of buttons) {
        const text = await page.evaluate((el) => el.textContent.trim().toLowerCase(), btn);
        if (text.includes(dataType.toLowerCase())) {
          await btn.click();
          console.log(`✅ Clicked on ${dataType} button`);
          clicked = true;
          break;
        }
      }

      if (!clicked) console.log(`⚠️ ${dataType} button not found, proceeding.`);
    } catch (err) {
      console.log("⚠️ Could not click data type button:", err.message);
    }

    await delay(2500);

    // --- Step 2: Set Column Order to Old → New ---
    try {
      await page.waitForSelector(".css-1m924t1-control", { visible: true, timeout: 10000 });
      const dropdown = await page.$(".css-1m924t1-control");
      await dropdown.click();
      await delay(1000);

      await page.evaluate(() => {
        const options = Array.from(document.querySelectorAll("div.css-1gv9wt6-singleValue, div[role='option']"));
        const target = options.find((opt) => opt.textContent.includes("Old to New"));
        if (target) target.click();
      });
      console.log("✅ Set Column Order to Old → New");
    } catch (err) {
      console.log("⚠️ Could not change column order:", err.message);
    }

    await delay(2500);

    // --- Step 3: Scroll to load Annual section ---
    console.log("⏬ Scrolling to Annual section...");
    await autoScroll(page);
    await delay(3000);

    // --- Step 4: Locate tables and pick the Annual one ---
    const tables = await page.$$("table");
    console.log(`📊 Found ${tables.length} tables on the page`);

    const annualTableData = await page.evaluate(() => {
      const allTables = Array.from(document.querySelectorAll("table"));
      const annualTable = allTables[1]; // second table (Annual)
      if (!annualTable) return { headers: [], rows: [] };

      const headers = Array.from(annualTable.querySelectorAll("thead tr th")).map((th) => th.innerText.trim());
      const rows = Array.from(annualTable.querySelectorAll("tbody tr")).map((tr) =>
        Array.from(tr.querySelectorAll("td")).map((td) => td.innerText.trim())
      );

      return { headers, rows };
    });

    const latestYearHeader =
      annualTableData.headers.length > 0
        ? annualTableData.headers[annualTableData.headers.length - 1]
        : "Unknown";

    const output = {
      companyUrl,
      dataType,
      type: "Annual",
      data_found: annualTableData.rows.length > 0,
      latest_year: latestYearHeader,
      headers: annualTableData.headers,
      rows: annualTableData.rows,
    };

    console.log(JSON.stringify(output, null, 2));
    await browser.close();
  } catch (err) {
    console.error(JSON.stringify({ error: err.message || "Unknown error" }));
    process.exit(1);
  }
})();

async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let totalHeight = 0;
      const distance = 500;
      const timer = setInterval(() => {
        const scrollHeight = document.body.scrollHeight;
        window.scrollBy(0, distance);
        totalHeight += distance;
        if (totalHeight >= scrollHeight - window.innerHeight) {
          clearInterval(timer);
          resolve();
        }
      }, 300);
    });
  });
}
