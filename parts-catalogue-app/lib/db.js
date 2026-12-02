// SQLite via Node's built-in node:sqlite (no native build step). Needs Node >= 22.3.
import fs from "node:fs";
import path from "node:path";

const SEED = [
  ["BRG-6204", "Deep Groove Ball Bearing 6204", "Motors & Drives", "Bearings", "Chrome steel", { Bore: "20 mm", OD: "47 mm", Width: "14 mm", "Load (dyn.)": "13.5 kN", "Max speed": "17,000 rpm" }],
  ["BRG-6306", "Deep Groove Ball Bearing 6306", "Motors & Drives", "Bearings", "Chrome steel", { Bore: "30 mm", OD: "72 mm", Width: "19 mm", "Load (dyn.)": "28.1 kN", "Max speed": "11,000 rpm" }],
  ["VLV-BV50", 'Ball Valve 2" Full Bore', "Fluid Handling", "Valves", "Stainless 316", { Size: "DN50", Pressure: "PN40", Temp: "-20 to 180 °C", End: "Flanged", Seat: "PTFE" }],
  ["VLV-CV25", 'Check Valve 1" Swing', "Fluid Handling", "Valves", "Brass", { Size: "DN25", Pressure: "PN16", Temp: "-10 to 120 °C", End: "Threaded BSP", Seat: "NBR" }],
  ["HSE-HY12", 'Hydraulic Hose 1/2" 2-wire', "Hydraulics", "Hoses", "Synthetic rubber", { ID: "12.7 mm", "Working pres.": "275 bar", Burst: "1,100 bar", Temp: "-40 to 100 °C", Standard: "EN 853 2SN" }],
  ["FTG-JIC8", 'JIC Straight Fitting 1/2"', "Hydraulics", "Fittings", "Carbon steel", { Thread: "3/4-16 UNF", Angle: "37° flare", Pressure: "400 bar", Plating: "Zinc-nickel", Standard: "SAE J514" }],
  ["BLT-SPB", "Wedge V-Belt SPB 2000", "Motors & Drives", "Belts", "Rubber/polyester", { Length: "2000 mm", "Top width": "16.3 mm", Height: "13 mm", Angle: "40°", Temp: "-30 to 80 °C" }],
  ["SEA-OR50", "O-Ring 50 x 3 mm", "Fluid Handling", "Seals", "FKM", { ID: "50 mm", "Cross-sec.": "3 mm", Hardness: "75 Shore A", Temp: "-20 to 200 °C", Standard: "ISO 3601" }],
  ["SEA-SH35", "Rotary Shaft Seal 35x52x7", "Motors & Drives", "Seals", "NBR", { Shaft: "35 mm", OD: "52 mm", Width: "7 mm", Temp: "-30 to 100 °C", "Max speed": "12 m/s" }],
  ["CYL-D40", "Pneumatic Cylinder Ø40 x 100", "Automation", "Cylinders", "Aluminium", { Bore: "40 mm", Stroke: "100 mm", Pressure: "10 bar", Mounting: "ISO 15552", Cushioning: "Adjustable" }],
  ["SNS-IND18", "Inductive Proximity Sensor M18", "Automation", "Sensors", "Stainless 304", { Thread: "M18", Range: "8 mm", Supply: "10–30 VDC", Output: "PNP NO", Rating: "IP67" }],
  ["FLT-H10", "Hydraulic Return Filter 10 µm", "Hydraulics", "Filters", "Carbon steel", { Rating: "10 µm", Flow: "120 L/min", Pressure: "10 bar", Port: 'G1"', Bypass: "3 bar" }],
];

function open() {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const file = path.resolve(process.env.DB_PATH || "./data/catalogue.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      app TEXT NOT NULL, cat TEXT NOT NULL, mat TEXT NOT NULL,
      specs TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER, sku TEXT NOT NULL, product_name TEXT NOT NULL,
      name TEXT NOT NULL, company TEXT NOT NULL, email TEXT NOT NULL,
      qty INTEGER NOT NULL, lead TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM products").get();
  if (n === 0) {
    const ins = db.prepare("INSERT INTO products (sku,name,app,cat,mat,specs) VALUES (?,?,?,?,?,?)");
    for (const [sku, name, app, cat, mat, specs] of SEED) ins.run(sku, name, app, cat, mat, JSON.stringify(specs));
  }
  return db;
}

// one connection per server process (survives dev hot reloads)
export const db = (globalThis.__partsDb ??= open());

export const parseProduct = (r) => ({ ...r, specs: JSON.parse(r.specs || "{}") });
