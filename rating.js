// rating.js
// Sadece races.json içindeki veriden (Son 10, Hnd, AGF) puan hesaplar

function parseLast10(str = "") {
  return str
    .split(/\s+/)
    .map((x) => parseInt(x, 10))
    .filter((n) => !isNaN(n) && n > 0);
}

function rateHorse(horse, oddsRank = 99) {
  const last10Arr = parseLast10(horse.last10 || horse.son10 || "");
  const hnd = parseInt(horse.hnd, 10) || 60; // ortalama 60 gibi düşünelim

  const raceCount = last10Arr.length || 1;
  const wins = last10Arr.filter((p) => p === 1).length;
  const places = last10Arr.filter((p) => p <= 3).length;
  const avgFinish =
    last10Arr.reduce((a, b) => a + b, 0) / raceCount;

  const winRate = wins / raceCount;
  const placeRate = places / raceCount;

  const last3 = last10Arr.slice(0, 3);
  const last3Avg =
    last3.length > 0
      ? last3.reduce((a, b) => a + b, 0) / last3.length
      : avgFinish;

  // Handikapı 40–80 aralığına sıkıştıralım
  const hndClamped = Math.max(40, Math.min(80, hnd));
  const hndScore = (80 - hndClamped) / 40; // 0–1 arası (düşük Hnd daha iyi)

  // Odds rank: 1 en çok tutulan
  const oddsScore = Math.max(0, 12 - oddsRank) / 11; // 0–1

  // Toplam puan formülü (0–100 civarı)
  const score =
    winRate * 35 +
    placeRate * 20 +
    (10 - avgFinish) * 4 +
    (10 - last3Avg) * 8 +
    hndScore * 15 +
    oddsScore * 15;

  let label = "BOMBA";
  if (score >= 88) label = "BANKO";
  else if (score >= 72) label = "FAVORİ";
  else if (score >= 58) label = "GİZLİ FAVORİ";
  else if (score >= 42) label = "SÜRPRİZ";

  return {
    score: Math.round(score),
    label,
    stats: {
      winRate,
      placeRate,
      avgFinish,
      last3Avg,
      hndClamped,
      oddsRank,
    },
  };
}

module.exports = { rateHorse };
