// updateHistory.js
// races.json içindeki atların geçmiş koşularını yenibeygir'den çekip data/history.json'a yazar

const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const racesPath = path.join(__dirname, "races.json");
const historyPath = path.join(__dirname, "data", "history.json");

function loadJsonSafe(p) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    return [];
  }
}

(async () => {
  const cities = loadJsonSafe(racesPath);

  if (!Array.isArray(cities) || cities.length === 0) {
    console.error(
      'races.json boş veya okunamadı, önce "node updateRaces.js" çalıştır.'
    );
    process.exit(1);
  }

  const horseNames = new Set();

  for (const city of cities) {
    if (!city.races) continue;
    for (const race of city.races) {
      if (!race.horses) continue;
      for (const h of race.horses) {
        if (h && h.name) horseNames.add(h.name.trim());
      }
    }
  }

  const horseList = Array.from(horseNames);
  console.log(`Toplam at: ${horseList.length}`);

  if (horseList.length === 0) {
    console.error(
      "Hiç at ismi bulunamadı. races.json yapısı değişmiş olabilir."
    );
    process.exit(1);
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();
  const historyResult = [];

  for (const [index, name] of horseList.entries()) {
    console.log(`\n[${index + 1}/${horseList.length}] At: ${name}`);

    try {
      const searchUrl =
        "https://yenibeygir.com/at/ara?kelime=" +
        encodeURIComponent(name);

      await page.goto(searchUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });

      await sleep(2000);

      const horseUrl = await page.evaluate(() => {
        const link =
          document.querySelector('a[href^="/at/"]') ||
          document.querySelector('table a[href^="/at/"]');
        return link ? link.href : null;
      });

      if (!horseUrl) {
        console.warn(`  ⚠ "${name}" için at sayfası bulunamadı.`);
        continue;
      }

      const fullHorseUrl = horseUrl.startsWith("http")
        ? horseUrl
        : "https://yenibeygir.com" + horseUrl;

      console.log("  At sayfası:", fullHorseUrl);

      await page.goto(fullHorseUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });

      await sleep(2000);

      const formRows = await page.evaluate(() => {
        const table = document.querySelector("table.table");
        if (!table) return [];

        const trs = Array.from(table.querySelectorAll("tbody tr"));
        const result = [];

        for (const tr of trs.slice(0, 8)) {
          const tds = tr.querySelectorAll("td");
          if (tds.length < 5) continue;

          const dateText = tds[0].innerText.trim();
          const trackText = tds[1].innerText.trim();
          const distText = tds[2].innerText.trim();
          const ganyanText = tds[3].innerText.trim();
          const posText = tds[tds.length - 2].innerText.trim();
          const runnersText = tds[tds.length - 1].innerText.trim();

          const pos = parseInt(posText, 10);
          const runners = parseInt(runnersText, 10);
          const ganyan = parseFloat(
            ganyanText
              .replace(",", ".")
              .replace("−", "")
              .replace("-", "")
          );

          result.push({
            tarih: dateText,
            pist: trackText,
            mesafe: distText,
            kosuDerece: isNaN(pos) ? null : pos,
            kosanSayisi: isNaN(runners) ? null : runners,
            ganyan: isNaN(ganyan) ? null : ganyan,
          });
        }

        return result;
      });

      if (!formRows || formRows.length === 0) {
        console.warn(`  ⚠ "${name}" için geçmiş koşu bulunamadı.`);
        continue;
      }

      historyResult.push({
        name,
        runs: formRows,
      });

      console.log(`  ✔ ${formRows.length} koşu kaydedildi.`);
    } catch (err) {
      console.error(`  ❌ "${name}" için hata:`, err.message);
    }
  }

  await browser.close();

  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(historyPath, JSON.stringify(historyResult, null, 2), "utf8");

  console.log(
    `\n✅ history.json güncellendi. Toplam at: ${historyResult.length}`
  );
  process.exit(0);
})();
