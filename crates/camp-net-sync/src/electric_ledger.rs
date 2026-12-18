//! Dormitory electricity balance history ledger with once-per-day deduplication.

use std::path::{Path, PathBuf};

use camp_net_core::{CampNetError, ElectricLedger, ElectricReading};
use chrono::Local;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
enum StoredReading {
    Modern(ElectricReading),
    Legacy {
        date: String,
        remain: f64,
        #[serde(default)]
        average: f64,
    },
}

/// Manages chronological dormitory ammeter readings persisted in JSON.
#[derive(Debug, Clone)]
pub struct ElectricLedgerStore {
    path: PathBuf,
}

impl ElectricLedgerStore {
    /// Creates an electricity ledger backed by `path`.
    #[must_use]
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    /// Separate meters without putting user-supplied text in file paths.
    /// Assign the former single ledger to the first configured meter once.
    pub fn for_meter(dir: &Path, provider: &str, meter: &str) -> Result<Self, CampNetError> {
        use sha2::{Digest, Sha256};
        let key = Sha256::digest(format!("{provider}\0{meter}"));
        let path = dir.join(format!("electric-{}.json", hex::encode(key)));
        let legacy = dir.join("electric_ledger.json");
        if !path.exists() && legacy.exists() {
            std::fs::rename(legacy, &path).map_err(|e| CampNetError::Storage(e.to_string()))?;
        }
        Ok(Self::new(path))
    }

    /// Serialize automatic and manual reads, checking the ledger before any network I/O.
    /// Failed requests leave the day eligible for a retry.
    pub async fn collect_today<F, Fut>(
        &self,
        meter: &str,
        fetch: F,
    ) -> Result<ElectricLedger, CampNetError>
    where
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = Result<f64, CampNetError>>,
    {
        static GATE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
        let _guard = GATE.lock().await;
        let ledger = self.load(meter)?;
        let date = Local::now().format("%Y-%m-%d").to_string();
        if ledger.readings.iter().any(|r| r.date == date) {
            return Ok(ledger);
        }
        let reading = fetch().await?;
        if !reading.is_finite() {
            return Err(CampNetError::NoData("无效电表读数".into()));
        }
        self.record_for_date(meter, &date, reading)
    }

    /// Returns the backing file path.
    #[must_use]
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Loads existing history for `ammeter_number`.
    pub fn load(&self, ammeter_number: &str) -> Result<ElectricLedger, CampNetError> {
        let mut readings = self.read_raw_list()?;
        recompute_averages(&mut readings);
        Ok(build_ledger(ammeter_number, readings))
    }

    /// Appends today's reading (`YYYY-MM-DD`) unless today is already recorded, returning updated ledger.
    pub fn record_today(
        &self,
        ammeter_number: &str,
        remain_kwh: f64,
    ) -> Result<ElectricLedger, CampNetError> {
        let today = Local::now().format("%Y-%m-%d").to_string();
        self.record_for_date(ammeter_number, &today, remain_kwh)
    }

    /// Records a reading for an explicit `YYYY-MM-DD` date (used by sync/tests), avoiding duplicate dates.
    pub fn record_for_date(
        &self,
        ammeter_number: &str,
        date: &str,
        remain_kwh: f64,
    ) -> Result<ElectricLedger, CampNetError> {
        let mut readings = self.read_raw_list()?;
        if !readings.iter().any(|r| r.date == date) {
            let mut reading = ElectricReading::default();
            reading.id = date.to_owned();
            reading.date = date.to_owned();
            reading.remain_kwh = remain_kwh;
            readings.push(reading);
            readings.sort_by(|a, b| a.date.cmp(&b.date));
        }
        recompute_averages(&mut readings);
        self.write_raw_list(&readings)?;
        Ok(build_ledger(ammeter_number, readings))
    }

    fn read_raw_list(&self) -> Result<Vec<ElectricReading>, CampNetError> {
        if !self.path.exists() {
            return Ok(Vec::new());
        }
        let raw = std::fs::read_to_string(&self.path).map_err(|err| {
            CampNetError::Storage(format!(
                "failed reading electric ledger {}: {err}",
                self.path.display()
            ))
        })?;
        if raw.trim().is_empty() {
            return Ok(Vec::new());
        }
        let stored: Vec<StoredReading> = serde_json::from_str(&raw).map_err(|err| {
            CampNetError::Storage(format!(
                "failed parsing electric ledger {}: {err}",
                self.path.display()
            ))
        })?;
        Ok(stored
            .into_iter()
            .map(|item| match item {
                StoredReading::Modern(mut r) => {
                    if r.id.is_empty() {
                        r.id = r.date.clone();
                    }
                    r
                }
                StoredReading::Legacy {
                    date,
                    remain,
                    average,
                } => {
                    let mut r = ElectricReading::default();
                    r.id = date.clone();
                    r.date = date;
                    r.remain_kwh = remain;
                    r.daily_average_kwh = average;
                    r
                }
            })
            .collect())
    }

    fn write_raw_list(&self, readings: &[ElectricReading]) -> Result<(), CampNetError> {
        if let Some(parent) = self.path.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent).map_err(|err| {
                CampNetError::Storage(format!(
                    "failed creating directory {}: {err}",
                    parent.display()
                ))
            })?;
        }
        let json = serde_json::to_string_pretty(readings).map_err(|err| {
            CampNetError::Storage(format!("failed serializing electric ledger: {err}"))
        })?;
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, json.as_bytes()).map_err(|err| {
            CampNetError::Storage(format!(
                "failed writing temp ledger {}: {err}",
                tmp.display()
            ))
        })?;
        std::fs::rename(&tmp, &self.path).map_err(|err| {
            CampNetError::Storage(format!(
                "failed replacing electric ledger {}: {err}",
                self.path.display()
            ))
        })
    }
}

fn recompute_averages(readings: &mut [ElectricReading]) {
    if readings.is_empty() {
        return;
    }
    readings[0].daily_average_kwh = 0.0;
    for i in 1..readings.len() {
        let prev = readings[i - 1].remain_kwh;
        let curr = readings[i].remain_kwh;
        let days = chrono::NaiveDate::parse_from_str(&readings[i].date, "%Y-%m-%d")
            .ok()
            .zip(chrono::NaiveDate::parse_from_str(&readings[i - 1].date, "%Y-%m-%d").ok())
            .map(|(d2, d1)| (d2 - d1).num_days().max(1) as f64)
            .unwrap_or(1.0);
        // Only treat decreasing balance as usage (recharge raises remaining kWh).
        readings[i].daily_average_kwh = ((prev - curr) / days).max(0.0);
    }
}

fn build_ledger(ammeter_number: &str, readings: Vec<ElectricReading>) -> ElectricLedger {
    let mut ledger = ElectricLedger::default();
    ledger.ammeter_number = ammeter_number.to_owned();
    if let Some(last) = readings.last() {
        ledger.latest_remain_kwh = Some(last.remain_kwh);
        ledger.latest_average_kwh = Some(last.daily_average_kwh);
    }
    ledger.readings = readings;
    ledger
}
