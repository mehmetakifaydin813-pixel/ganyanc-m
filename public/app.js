import React, { useMemo } from "react";
import "./styles.css"; // Eğer App.css kullanıyorsan ismini buna göre değiştir
import racesData from "./races.json";
import { Doughnut } from "react-chartjs-2";
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
} from "chart.js";

ChartJS.register(ArcElement, Tooltip, Legend);

// ------------------ HESAP / KATEGORİ ------------------

// Last10 ortalamasına göre puan
function scoreFromLast10(last10Str) {
  if (!last10Str) return 0;
  const nums = last10Str
    .split(" ")
    .map((n) => parseInt(n, 10))
    .filter((n) => !isNaN(n) && n >= 0);

  if (nums.length === 0) return 0;

  const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
  // 1’e yakınsa iyi, 10’a yaklaştıkça kötü
  return Math.max(0, 22 - avg * 2);
}

// AGF küçükse favori demek → daha çok puan
function scoreFromAgf(agfStr) {
  const agf = parseInt(agfStr, 10);
  if (isNaN(agf)) return 0;
  const capped = Math.min(agf, 40);
  return Math.max(0, 30 - capped);
}

// Handikap puan
function scoreFromHandicap(hndStr) {
  const hnd = parseInt(hndStr, 10);
  if (isNaN(hnd)) return 0;
  const capped = Math.min(hnd, 80);
  return capped / 2; // max ~40
}

// Toplam puan
function calculateScore(horse) {
  const base = 40;
  const last10Score = scoreFromLast10(horse.last10 || "");
  const agfScore = scoreFromAgf(horse.agf || "");
  const hndScore = scoreFromHandicap(horse.hnd || "");
  return Math.round(base + last10Score + agfScore + hndScore);
}

// BANKO / FAVORİ / SÜRPRİZ / BOMBA dağılımı
function assignCategories(sortedHorses) {
  if (sortedHorses.length === 0) return [];

  return sortedHorses.map((h, index) => {
    let kategori = "BOMBA";

    if (index === 0) {
      kategori = "BANKO";
    } else if (index === 1) {
      kategori = "FAVORİ";
    } else if (index === 2 || index === 3) {
      kategori = "SÜRPRİZ";
    } else {
      kategori = "BOMBA";
    }

    return { ...h, kategori };
  });
}

// ------------------ CHART BİLEŞENİ ------------------

function RaceChart({ horses }) {
  const topHorses = useMemo(
    () => [...horses].sort((a, b) => b.score - a.score).slice(0, 5),
    [horses]
  );

  const data = {
    labels: topHorses.map((h) => h.name),
    datasets: [
      {
        label: "Puan",
        data: topHorses.map((h) => h.score),
        backgroundColor: [
          "#2563eb",
          "#f97316",
          "#22c55e",
          "#e11d48",
          "#a855f7",
        ],
        borderColor: "#050816",
        borderWidth: 2,
      },
    ],
  };

  const options = {
    cutout: "55%",
    plugins: {
      legend: {
        position: "bottom",
        labels: {
          color: "#e5e7eb",
          font: { size: 10 },
          padding: 12,
        },
      },
      tooltip: {
        callbacks: {
          label: (context) => {
            const label = context.label || "";
            const value = context.raw || 0;
            return `${label} – Puan: ${value}`;
          },
        },
      },
    },
    responsive: true,
    maintainAspectRatio: false,
  };

  return (
    <div className="race-chart">
      <Doughnut data={data} options={options} />
    </div>
  );
}

// ------------------ ANA APP ------------------

function App() {
  // JSON'daki veriyi zenginleştir
  const meetings = useMemo(() => {
    return racesData.map((city) => {
      const races = city.races.map((race) => {
        const horsesWithScore = race.horses.map((h) => ({
          ...h,
          score: calculateScore(h),
        }));

        const sorted = horsesWithScore.sort((a, b) => b.score - a.score);
        const withCategories = assignCategories(sorted);

        return {
          ...race,
          horses: withCategories,
        };
      });

      return { ...city, races };
    });
  }, []);

  return (
    <div className="app-root">
      {/* ÜST BAR */}
      <header className="app-header">
        <div className="logo-area">
          <span className="logo-dot" />
          <div>
            <h1>Ganyan Analiz – Yeni Beygir AI</h1>
            <p>
              TJK & geçmiş performans verileriyle koşu bazında
              <span> yapay zeka destekli </span>
              <strong>banko / favori / sürpriz / bomba</strong> sınıflandırması.
            </p>
          </div>
        </div>

        <div className="meeting-chips">
          {meetings.map((m) => (
            <a
              key={m.id}
              href={`#${m.id}`}
              className="chip"
            >
              {m.name} <span className="chip-date">{m.date}</span>
            </a>
          ))}
        </div>
      </header>

      {/* ANA İÇERİK */}
      <main className="app-main">
        {meetings.map((meeting) => (
          <section
            key={meeting.id}
            id={meeting.id}
            className="meeting-section"
          >
            <div className="meeting-header">
              <h2>{meeting.name}</h2>
              <span className="meeting-date">
                Yarış Günü: {meeting.date}
              </span>
            </div>

            {meeting.races.map((race) => (
              <article key={race.id} className="race-card">
                <div className="race-header">
                  <div>
                    <h3>{race.name}</h3>
                    <p className="race-info">
                      {race.info} • Saat: {race.time}
                    </p>
                  </div>
                  <div className="race-badges">
                    <span className="badge badge-bank">
                      BANKO: 1
                    </span>
                    <span className="badge badge-fav">
                      FAVORİ: 1
                    </span>
                    <span className="badge badge-surpr">
                      SÜRPRİZ: 2
                    </span>
                    <span className="badge badge-bomb">
                      BOMBA: {Math.max(race.horses.length - 4, 0)}
                    </span>
                  </div>
                </div>

                <div className="race-body">
                  {/* TABLO */}
                  <div className="race-table-wrapper">
                    <table className="race-table">
                      <thead>
                        <tr>
                          <th>No</th>
                          <th>At Adı</th>
                          <th>Kategori</th>
                          <th>Puan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {race.horses.map((horse) => (
                          <tr
                            key={horse.no}
                            className={`row-${horse.kategori.toLowerCase()}`}
                          >
                            <td>{horse.no}</td>
                            <td className="horse-name">{horse.name}</td>
                            <td>{horse.kategori}</td>
                            <td>{horse.score}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* GRAFİK */}
                  <RaceChart horses={race.horses} />
                </div>
              </article>
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}

export default App;
