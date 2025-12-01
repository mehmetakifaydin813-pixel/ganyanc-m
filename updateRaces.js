// updateRaces.js

const fs = require("fs");
const cheerio = require("cheerio");
const fetch = (...args) =>
  import("node-fetch").then(({ default: fetch }) => fetch(...args));

// Şehir isimleri için map (slug -> görünen ad)
const CITY_META = {
  adana: { id: "adana", name: "Adana", country: "TR" },
  ankara: { id: "ankara", name: "Ankara", country: "TR" },
  bursa: { id: "bursa", name: "Bursa", country: "TR" },
  istanbul: { id: "istanbul", name: "İstanbul", country: "TR" },
  izmir: { id: "izmir", name: "İzmir", country: "TR" },
  kocaeli: { id: "kocaeli", name: "Kocaeli", country: "TR" },
  samsun: { id: "samsun", name: "Samsun", country: "TR" },
  sanliurfa: { id: "sanliurfa", name: "Şanlıurfa", country: "TR" },
  diyarbakir: { id: "diyarbakir", name: "Diyarbakır", country: "TR" },
};

// -------------- Tarihi çöz (argüman varsa onu, yoksa bugünü) --------------
function resolveDate() {
  let arg = process.argv[2]; // örn "01.12.2025" veya "01-12-2025"

  if (arg) {
    arg = arg.replace(/\./g, "-");
    return arg;
  }

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

const DATE = resolveDate(); // "01-12-2025" gibi
console.log("Hedef tarih:", DATE);

// -------------- 1) O gün hangi şehirlerde yarış var? --------------
async function getCitiesForDate() {
  const url = `https://yenibeygir.com/${DATE}`;
  console.log("Tarih sayfası:", url);

  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.log("Tarih sayfası bulunamadı, tüm şehirler denenecek.");
      return Object.keys(CITY_META);
    }

    const html = await res.text();
    const $ = cheerio.load(html);

    const set = new Set();

    // Örn href="/01-12-2025/adana" gibi linkleri yakala
    $(`a[href^="/${DATE}/"]`).each((i, el) => {
      const href = $(el).attr("href") || "";
      const parts = href.split("/"); // ["", "01-12-2025", "adana", ...]
      if (parts.length >= 3) {
        const slug = parts[2].toLowerCase();
        if (CITY_META[slug]) {
          set.add(slug);
        }
      }
    });

    if (set.size === 0) {
      console.log(
        "Bu tarihte şehir bulunamadı, fallback: tüm şehirler denenecek."
      );
      return Object.keys(CITY_META);
    }

    const cities = Array.from(set);
    console.log("Bu tarihte bulunan şehirler:", cities.join(", "));
    return cities;
  } catch (err) {
    console.log("Tarih sayfası hatası:", err.message);
    return Object.keys(CITY_META);
  }
}

// -------------- 2) Belirli şehir için yarışları çek --------------
async function fetchCityRaces(city) {
  const url = `https://yenibeygir.com/${DATE}/${city}`;
  console.log(`→ ${city} çekiliyor: ${url}`);

  try {
    const res = await fetch(url);

    if (!res.ok) {
      console.log(`   Hata: ${city} HTTP ${res.status}`);
      return [];
    }

    const html = await res.text();
    const $ = cheerio.load(html);

    const races = [];

    $(".yarisRow").each((i, row) => {
      const header = $(row).find(".yarisHeader");

      const kosuNo = header.find(".yarisNo span").first().text().trim();
      const kosuSaat = header.find(".yarisSaat span").text().trim();
      const kosuTur = header.find(".yarisTur span").first().text().trim();
      const kosuGrup = header.find(".yarisGrup span").text().trim();
      const kosuMesafe = header
        .find(".yarisMesafePist .kumpist")
        .text()
        .trim();
      const pistDurumu = header
        .find(".yarisMesafePist .pistDurumu")
        .text()
        .trim();

      const raceObj = {
        id: `${city}-${i + 1}`,
        name: `${kosuNo}. Koşu – ${kosuTur} – ${kosuMesafe}`,
        time: kosuSaat,
        info: `${kosuGrup} | ${pistDurumu}`,
        horses: [],
      };

      $(row)
        .find("table.kosanAtlar tbody tr")
        .each((j, hRow) => {
          const cell = $(hRow).find("td");
          if (cell.length === 0) return;

          const horseName = cell.eq(2).find(".atisimlink").text().trim();
          if (!horseName) return;

          raceObj.horses.push({
            agf: cell.eq(0).text().trim(),
            no: cell.eq(1).text().trim(),
            name: horseName,
            age: cell.eq(3).text().trim(),
            weight: cell.eq(4).text().trim(),
            jockey: cell.eq(5).text().replace(/\s+/g, " ").trim(),
            owner: cell.eq(7).text().replace(/\s+/g, " ").trim(),
            gate: cell.eq(8).text().trim(),
            last10: cell.eq(9).text().replace(/\s+/g, " ").trim(),
            hnd: cell.eq(10).text().trim(),
            gs20: cell.eq(11).text().trim(),
            s: cell.eq(12).text().trim(),
          });
        });

      races.push(raceObj);
    });

    console.log(`   → ${city}: ${races.length} koşu bulundu`);
    return races;
  } catch (err) {
    console.log(`Şehir hatası (${city}):`, err.message);
    return [];
  }
}

// -------------- 3) Hepsini topla ve races.json'a yaz --------------
async function main() {
  const cities = await getCitiesForDate();
  const result = [];

  for (const city of cities) {
    const races = await fetchCityRaces(city);

    if (!races || races.length === 0) {
      console.log(`   → ${city}: bu tarihte koşu yok, JSON'a eklenmedi.`);
      continue;
    }

    result.push({
      ...CITY_META[city],
      date: DATE,
      races,
    });
  }

  if (result.length === 0) {
    console.warn("⚠ Bu tarihte hiçbir şehir için koşu bulunamadı.");
  }

  fs.writeFileSync("races.json", JSON.stringify(result, null, 2), "utf8");
  console.log("✔ races.json GÜNCELLENDİ");
}

main();
