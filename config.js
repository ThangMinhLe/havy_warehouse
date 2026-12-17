export const DEFAULT_SPREADSHEET_ID = "1D_Hh13J0NBqLMNPZezAqc_2Jor2GW43-rFzViXqqAUs";
export const DEFAULT_PORT = Number(process.env.PORT) || 3000;
export const DEFAULT_POLL_INTERVAL_MS = 15000;

export const TRACKED_SHEETS = [
  { title: "WUN", gid: "848807232", profile: "wun_standard", group: "WUN" },
  { title: "WUN_SMEG", gid: "956961925", profile: "wun_standard", group: "WUN", defaultBrand: "SMEG" },
  { title: "WUN_HCK", gid: "1875422024", profile: "wun_hck", group: "WUN", defaultBrand: "HCK" },
  { title: "WUN_EKO", gid: "1030727632", profile: "wun_eko", group: "WUN", defaultBrand: "EKO" },
  { title: "WUN_ATERIE", gid: "1500687441", profile: "wun_aterie", group: "WUN", defaultBrand: "ARIETE" },
  { title: "Wun_Finish", gid: "542148241", profile: "wun_standard", group: "WUN", defaultBrand: "FINISH" },
  { title: "wun_CUITISAN", gid: "1919012129", profile: "wun_standard", group: "WUN", defaultBrand: "CUITISAN" },
  { title: "wun_IMPERIAL LONDON", gid: "754562819", profile: "wun_standard", group: "WUN", defaultBrand: "IMPERIAL LONDON" },
  { title: "KHO_BCA", gid: "781780644", profile: "kho_bca", group: "BCA" },
  { title: "samsonite", gid: "214276602", profile: "samsonite", group: "SAMSONITE", defaultBrand: "SAMSONITE" }
];
