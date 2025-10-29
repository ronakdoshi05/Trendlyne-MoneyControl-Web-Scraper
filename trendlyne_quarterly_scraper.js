const puppeteer = require("puppeteer");

(async () => {
  try {
    const companyUrl = process.argv[2];
    const dataType = (process.argv[3] || "Consolidated").trim(); // Consolidated / Standalone

    if (!companyUrl) {
      console.error("❌ No URL provided.");
      process.exit(1);
    }

    console.log(`Navigating to Financials page: ${companyUrl}`);
    console.log(`📘 Data type requested: ${dataType}`);

    const browser = await puppeteer.launch({
      headless: false, // change to true for silent runs
      defaultViewport: null,
      args: ["--start-maximized"],
      slowMo: 40,
    });

    const page = await browser.newPage();
    await page.goto(companyUrl, { waitUntil: "domcontentloaded", timeout: 0 });

    const delay = (ms) => new Promise((res) => setTimeout(res, ms));

    // Wait for Trendlyne’s scripts to finish loading
    await delay(4000);

    // --- Step 1: Ensure we are on the Financials page (and not News) ---
async function ensureFinancialsTab(page) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const url = page.url();
      if (!url.includes("/financials")) {
        console.log("⚠️ Not on financials page, forcing redirect...");
        await page.goto(companyUrl + "financials/quarterly/", { waitUntil: "domcontentloaded", timeout: 0 });
        await delay(4000);
      }

      // Check active tab
      const activeTab = await page.evaluate(() => {
        const active = document.querySelector(".nav-link.active");
        return active ? active.innerText.trim().toLowerCase() : "";
      });

      if (activeTab.includes("news")) {
        console.log(`⚠️ Attempt ${attempt}: On News tab — switching to Financials...`);
        const financeTab = await page.$("a[href*='financials']");
        if (financeTab) {
          await page.evaluate(el => el.click(), financeTab);
          await delay(5000);
        }
      }

      // Verify table presence
      const tableFound = await page.$("table");
      if (tableFound) {
        console.log("✅ Financials table found!");
        return true;
      } else {
        console.log(`⚠️ Attempt ${attempt}: Table not yet loaded, retrying...`);
      }

    } catch (err) {
      console.log(`⚠️ Attempt ${attempt} failed: ${err.message}`);
    }

    // Retry with reload
    if (attempt < 2) {
      await page.reload({ waitUntil: "domcontentloaded" });
      await delay(5000);
    }
  }

  throw new Error("Failed to load financials tab after 2 attempts.");
}

// --- Step 2: Switch to Quarterly tab (after ensuring Financials loaded) ---
async function openQuarterlyTab(page) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const quarterlyTab = await page.$("a[href*='quarterly']");
      if (quarterlyTab) {
        await page.evaluate(el => el.click(), quarterlyTab);
        console.log("✅ Switched to Quarterly tab");
        await delay(4000);

        // Wait for table again
        await page.waitForSelector("table", { timeout: 15000 });
        return true;
      }
    } catch (err) {
      console.log(`⚠️ Attempt ${attempt} to open Quarterly tab failed: ${err.message}`);
      await delay(4000);
    }
  }

  throw new Error("Failed to open Quarterly tab after retries.");
}


    // --- Step 3: Click on Data Type (Consolidated / Standalone) ---
    try {
      await page.waitForSelector("span[class*='tl__btn']", { timeout: 10000 });
      const buttons = await page.$$("span[class*='tl__btn']");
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

      if (!clicked) {
        console.log(`⚠️ ${dataType} button not found, proceeding without switch.`);
      }
    } catch (err) {
      console.log("⚠️ Could not click data type button:", err.message);
    }

    await delay(2500);

    // --- Step 4: Set Column Order → Old to New ---
    try {
      const dropdown = ".css-1m924t1-control";
      await page.waitForSelector(dropdown, { visible: true, timeout: 10000 });
      await page.click(dropdown);
      await delay(1000);

      await page.evaluate(() => {
        const options = Array.from(document.querySelectorAll("div[role='option'], div.css-1gv9wt6-singleValue"));
        const match = options.find((opt) => opt.textContent.trim().includes("Old to New"));
        if (match) match.click();
      });

      console.log("✅ Set Column Order to Old → New");
    } catch (err) {
      console.log("⚠️ Failed to set column order:", err.message);
    }

    await delay(3000);

    // --- Step 5: Load and extract table ---
    await page.waitForSelector("table", { timeout: 120000 });
    await autoScroll(page);

    const expandButtons = await page.$$("table tr td .fa-chevron-down");
    for (const btn of expandButtons) {
      try {
        await page.evaluate((el) => el.click(), btn);
        await delay(150);
      } catch {}
    }

    const tableData = await page.evaluate(() => {
      const table = document.querySelector("table");
      if (!table) return { headers: [], rows: [] };

      const headers = Array.from(table.querySelectorAll("thead tr th")).map((th) => th.innerText.trim());
      const rows = Array.from(table.querySelectorAll("tbody tr")).map((tr) =>
        Array.from(tr.querySelectorAll("td")).map((td) => td.innerText.trim())
      );

      return { headers, rows };
    });

    const latestQuarter =
      tableData.headers.length > 0 ? tableData.headers[tableData.headers.length - 1] : "Unknown";

    const output = {
      companyUrl,
      dataType,
      type: "Quarterly",
      data_found: tableData.rows.length > 0,
      latest_quarter: latestQuarter,
      headers: tableData.headers,
      rows: tableData.rows,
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
      }, 200);
    });
  });
}
