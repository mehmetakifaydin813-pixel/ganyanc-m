const express = require("express");
const path = require("path");

const app = express();
const PORT = 3000;

// public klasörünü aç
app.use(express.static(path.join(__dirname, "public")));

// races.json dosyasını servis et
app.get("/races.json", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "races.json"));
});

app.listen(PORT, () =>
  console.log(`Server çalışıyor: http://localhost:${PORT}`)
);
