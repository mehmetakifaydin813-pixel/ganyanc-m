import os
import json
import time
import logging
from datetime import datetime
from typing import Dict, List, Optional

import requests
from bs4 import BeautifulSoup

# ----------------------------------------------------
#  TEMEL AYARLAR
# ----------------------------------------------------

BASE_URL = "https://yenibeygir.com"

TRACKS = {
    "sanliurfa": {"name": "Şanlıurfa", "country": "TR"},
    "bursa": {"name": "Bursa", "country": "TR"},
}

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0 Safari/537.36"
    )
}

logging.basicConfig(
    level=logging.INFO,
    format="[%(levelname)s] %(message)s",
)

# ----------------------------------------------------
#  YARDIMCILAR
# ----------------------------------------------------


def today_str() -> str:
    return datetime.now().strftime("%d-%m-%Y")


def get_soup(url: str) -> Optional[BeautifulSoup]:
    try:
        logging.info(f"İstek: {url}")
        resp = requests.get(url, headers=HEADERS, timeout=15)
        resp.raise_for_status()
        return BeautifulSoup(resp.text, "html.parser")
    except Exception as e:
        logging.error(f"İstek hatası ({url}): {e}")
        return None


def normalize(text: str) -> str:
    if text is None:
        return ""
    return " ".join(text.replace("\xa0", " ").split())


COLUMN_ALIASES: Dict[str, List[str]] = {
    "agf": ["agf"],
    "no": ["no", "start no", "bitiş no", "bit no"],
    "name": ["at", "at ismi", "at adı", "at adi"],
    "age": ["yaş", "yas"],
    "weight": ["kilo", "kg"],
    "jockey": ["jokey", "jokey / apranti", "jokey/apranti"],
    "owner": ["sahibi", "sahip"],
    "gate": ["b.a.", "b.a", "start kapısı", "start kapi"],
    "last10": ["son 10", "son10"],
    "hnd": ["hnd", "handikap"],
    "gs20": ["g/s20", "g/s 20", "gs20"],
}


def map_columns(header_cells: List[str]) -> Dict[str, int]:
    mapping: Dict[str, int] = {}
    for idx, raw in enumerate(header_cells):
        text = raw.lower()
        for key, aliases in COLUMN_ALIASES.items():
            if key in mapping:
                continue
            if any(alias in text for alias in aliases):
                mapping[key] = idx
    return mapping


def get_cell(row_tds: List[str], col_map: Dict[str, int], key: str) -> str:
    idx = col_map.get(key)
    if idx is None or idx >= len(row_tds):
        return ""
    return normalize(row_tds[idx])


def get_name_from_td(td_tag) -> str:
    """
    At ismi hücresi:
      1. satır: yalnız atın adı
      2. satır: soy kütük / açıklama
    Biz sadece 1. satırı alıyoruz.
    """
    if td_tag is None:
        return ""

    # Önce link veya kalın yazıyı dene (genelde at ismi onlar)
    a = td_tag.find("a")
    if a:
        return normalize(a.get_text())

    strong = td_tag.find("strong")
    if strong:
        return normalize(strong.get_text())

    # Hiçbiri yoksa ilk satırı al
    text = td_tag.get_text("\n")
    first_line = text.split("\n")[0]
    return normalize(first_line)


# ----------------------------------------------------
#  PARSING
# ----------------------------------------------------


def parse_track(date_str: str, track_slug: str, track_info: Dict[str, str]) -> Dict:
    url = f"{BASE_URL}/{date_str}/{track_slug}"
    soup = get_soup(url)
    if soup is None:
        return {
            "id": track_slug,
            "name": track_info["name"],
            "country": track_info["country"],
            "date": date_str,
            "races": [],
        }

    races: List[Dict] = []

    tables = soup.select("table")
    if not tables:
        logging.warning(f"{track_slug}: hiç tablo bulunamadı.")
    else:
        logging.info(f"{track_slug}: {len(tables)} tablo bulundu.")

    race_index = 0

    for table in tables:
        heading = table.find_previous(["h2", "h3", "h4"])
        race_name = normalize(heading.get_text()) if heading else ""
        race_index += 1
        if not race_name:
            race_name = f"{race_index}. Koşu"

        thead = table.find("thead")
        if not thead:
            continue

        header_cells = [
            normalize(th.get_text())
            for th in thead.select("tr th, tr td")
        ]
        col_map = map_columns(header_cells)

        if "name" not in col_map or "jockey" not in col_map:
            # Bu tablo yarış tablosu değil, atla
            continue

        tbody = table.find("tbody")
        if not tbody:
            continue

        horses: List[Dict] = []

        for tr in tbody.find_all("tr"):
            td_tags = tr.find_all("td")
            tds = [normalize(td.get_text()) for td in td_tags]

            if not tds or all(not c for c in tds):
                continue

            # Normal hücreler
            horse = {
                "agf": get_cell(tds, col_map, "agf"),
                "no": get_cell(tds, col_map, "no"),
                "age": get_cell(tds, col_map, "age"),
                "weight": get_cell(tds, col_map, "weight"),
                "jockey": get_cell(tds, col_map, "jockey"),
                "owner": get_cell(tds, col_map, "owner"),
                "gate": get_cell(tds, col_map, "gate"),
                "last10": get_cell(tds, col_map, "last10"),
                "hnd": get_cell(tds, col_map, "hnd"),
                "gs20": get_cell(tds, col_map, "gs20"),
                "s": "",
            }

            # İSİM için özel işlem: sadece ilk satır
            name_idx = col_map.get("name")
            if name_idx is not None and name_idx < len(td_tags):
                horse["name"] = get_name_from_td(td_tags[name_idx])
            else:
                horse["name"] = get_cell(tds, col_map, "name")

            if horse["name"]:
                horses.append(horse)

        if not horses:
            continue

        race_obj = {
            "id": f"{track_slug}-{race_index}",
            "name": race_name,
            "time": "",
            "info": "",
            "horses": horses,
        }
        races.append(race_obj)

    return {
        "id": track_slug,
        "name": track_info["name"],
        "country": track_info["country"],
        "date": date_str,
        "races": races,
    }


def save_races_json(data: List[Dict], output_path: str) -> None:
    try:
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        logging.info(f"races.json güncellendi: {output_path}")
    except Exception as e:
        logging.error(f"races.json yazma hatası: {e}")


# ----------------------------------------------------
#  MAIN
# ----------------------------------------------------


def main():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    output_path = os.path.join(base_dir, "races.json")

    date_str = today_str()
    logging.info(f"Tarih: {date_str}")

    all_tracks: List[Dict] = []
    for slug, info in TRACKS.items():
        all_tracks.append(parse_track(date_str, slug, info))
        time.sleep(1.5)

    save_races_json(all_tracks, output_path)


if __name__ == "__main__":
    main()
